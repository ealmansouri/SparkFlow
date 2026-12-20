# SparkFlow product and engineering context

## Product direction

Build a premium, mobile-first subscription service for UK electricians, from sole traders to firms with supervisors. The opportunity comes from reported frustrations with iCertifi and NICEIC software around usability, lost work, synchronisation and pricing. Validate these assumptions with electricians before setting prices.

The key field test is whether an electrician can start a visit, lose connectivity, close and reopen the app, finish the inspection and hand it to a supervisor without retyping or losing work. Make the save state obvious throughout. Prioritise this journey over feature breadth.

The full journey links a customer and property to repeat inspections, structured certification, professional PDF reports, remedial quotes, invoices and reminders. Keep pricing transparent and make it easy for firms to export their work.

## Current baseline · 0.1.0

The repository contains a local note-taking and estimating prototype for fictitious data. See [README.md](README.md) for operation and [AGENTS.md](AGENTS.md) for working rules.

| Area | What exists |
| --- | --- |
| Shell | `index.html` loads local Lucide icons and plain scripts. `style.css` handles responsive screens and print. No build or server is required. |
| Workflow | `app.js` owns forms, queued saves, search, examples, review labels, estimates and print views. Customer and property records live in the directory. Inspections retain snapshots of client name and address. Circuit notes include optional readings. Observations support a compressed image and caption. |
| Persistence | `storage.js` uses IndexedDB `sparkflow-local` version 2, stores `catalog` and `inspections`, keyed by UUID. Save and delete compare revisions transactionally. A stale tab can export its work before reloading. |
| Recovery | Manual unencrypted v3 JSON with items and catalog. v1/v2 imports and single-draft downloads remain supported. Restore adds fresh draft copies in one transaction. Repeating an import creates duplicates. Browser profile or file location changes can strand data. |
| Tests | `workflow.test.cjs` runs through Node's test runner and Playwright Core in offline Edge, including print layout, reload, restore, repeat visits and a two-tab conflict. |

File mode remains standalone. An optional Node loopback pilot adds shared review and an installable shell. Browser printing covers notes, estimates, quotations and invoices. Visits support calendar export.

## Proposed production architecture

These are design defaults for future implementation. No framework, hosting provider, subscription price or launch date has been committed.

### Deployment and boundaries

- **Client** — Move incrementally to a TypeScript progressive web app over HTTPS. Cache the versioned app shell for offline launch. Keep working records and pending writes in IndexedDB. Separate domain rules, screen state and storage adapters before replacing screens. Test offline storage durability on intended phones before committing to web-only delivery.
- **Service** — Start with a modular TypeScript application exposing a versioned HTTP API and a background worker from the same codebase. A single transactional database keeps revisions, permissions and document transitions consistent. Split services only when measured load or operational needs justify it.
- **Storage** — Use managed PostgreSQL for shared records and private object storage for PDFs and future attachments. Commit job requests alongside business changes in a transactional outbox. Workers retry safely using stable job IDs, record failures and support replay.
- **Identity** — Use managed authentication and individual accounts. A firm is a tenant. Membership grants scoped permissions for administration, inspection and supervision. Derive access from authenticated membership on every request. Enforce tenant boundaries in database policies, foreign keys, jobs and file access. Test cross-firm denial.

### Data ownership

| Module | Owns and protects |
| --- | --- |
| Directory | Customers, properties and their relationships over time. Use stable IDs. Preserve the client and site details recorded for each visit. |
| Inspections | Visits, versioned form definitions, boards, circuits, readings, observations and revision history. Copy contact details for repeat visits, never readings or findings. |
| Certification | Submitted snapshots, reviewer decisions, issue history and PDF artefacts. Bind approval to an exact revision, actor and timestamp. Preserve issued originals and link amendments. |
| Remedials | Quote lines linked to observations, accepted quote snapshots and invoices. Keep agreed prices independent of later edits. |
| Reminders | Due dates, preferences, delivery attempts and cancellation. Deduplicate per visit, recipient and reminder window. |
| Subscriptions | Firm plans, seats and entitlements. Reconcile verified provider events idempotently. Keep SaaS billing separate from invoices electricians send customers. |

### Offline write and recovery contract

1. Save the draft and a pending operation atomically on the device. Include a stable operation ID, record ID, base server revision and payload. Track local edit sequence separately. Distinguish unsaved, saved on device, pending sync, synced, conflict and failed states.
2. Retry on launch, reconnect and manual request. Send operations in record order. The API rechecks membership and validates the operation. In one transaction, deduplicate retries, compare revisions, persist the change and audit entry, and record the acknowledgement. A lost response must be safe to retry.
3. Advance the local acknowledgement only for the confirmed operation. Preserve later local edits. Pull changes by tenant-scoped cursor, including deletion markers. Commit changes and cursor together. Never replace pending edits during refresh or full resync.
4. On stale revision or concurrent deletion, retain both versions and let the user compare, reconcile or save a separate draft. On revoked access, stop sync and protect pending work from other accounts. Require online authorisation for approval and issue.
5. **Sync and backup have separate failure modes.** Unsynced work exists only on the device. Automate encrypted database backups, point-in-time recovery and protected object versions. Define acceptable data loss and recovery time before pilot. Rehearse isolated restores and verify record counts, revisions and PDF hashes against those targets.

### Certification and operational safeguards

- Before implementing formal certification, have a qualified UK practitioner validate current requirements, structured schedules, terminology, layouts, sign-off rules and representative examples. Record the reviewed form version and acceptance evidence. Start with one agreed certificate type. Never present prototype notes as an EICR.
- Proposed flow runs from draft to submitted, then returned for changes or approved, then issued. Changes invalidate prior approval. Generate PDFs from immutable snapshots and pinned templates. Store the exact file, template version and checksum. Test long schedules, page breaks and missing fields.
- Before live data, review privacy, data retention, deletion, device loss, offline access expiry and account switching. Encrypt transport and stored data, restrict access to backups and keep secrets outside the client. Prevent sensitive records entering diagnostics.
- Separate development, staging and production. Automate tests, compatible migrations and rollback checks. Monitor failed saves, oldest pending operation, conflicts, job failures and backup age. Assign incident owners and rehearse recovery before rollout.

## Delivery roadmap

Advance on evidence. The phases below describe proposed work, not released features.

| Phase | Deliverable | Exit evidence |
| --- | --- | --- |
| 1. Protect the prototype | Capture synthetic v1 fixtures, isolate validation and persistence from rendering, add failure tests. Interview electricians about field work and pricing. | Existing offline suite passes. Failed writes remain recoverable. Invalid imports leave records intact. Valid imports preserve notes and totals. |
| 2. Establish the hosted foundation | Introduce typed contracts, firm accounts, directory, API, database migrations and automated backup in staging. Build an explicit v1 import with preview and reconciliation. | Two firms cannot read each other's data. A synthetic migration and restore reconcile. Users can retain the original local copy. |
| 3. Prove offline reliability | Ship an offline inspection draft through the full sync path. Exercise upgrades, device restart, storage pressure, expired sessions and concurrent edits. | Two devices converge after reconnect. Duplicate retries create no duplicate work. Conflicting edits survive. Recovery drills meet agreed targets. |
| 4. Validate certification | Apply practitioner review before building the first structured workflow, supervisor permissions and versioned PDF release. | Practitioner accepts representative outputs. Unauthorised and stale approvals fail. Issued originals remain retrievable after amendment. |
| 5. Complete the customer journey | Link findings to quotations and invoices. Add scheduled inspection reminders and delivery history. | Accepted totals remain stable. Rescheduling suppresses obsolete reminders. Retries cannot duplicate invoices or sends. |
| 6. Prepare paid launch | Pilot transparent subscriptions, seat management, export and cancellation. Review accessibility, support and incident procedures. | Trial, renewal, payment failure and cancellation are tested. Firms can recover and export work. Pilot feedback supports pricing and release. |

**Phase 1 progress** — The offline tests now cover aborted writes, retry, conflicting edits, single-draft recovery, fresh cross-tab exports, malformed imports, transaction rollback and totals from `fixtures/v1.json`. Import validation lives in `backup.js`. The original recovery release used version 1. recovery.js journals pending edits synchronously in localStorage. Web Locks exclude live tabs. Startup validates abandoned snapshots and adds separate drafts, retaining snapshots on failed recovery. No database migration is needed. Offline tests cover rapid edits, conflicts and restarting Edge after failed writes. Recovery depends on available browser storage.

**Next engineering task** — Measure journal cost on large inspections and validate the workflow with electricians. A hosted origin cannot assume access to the existing file-based database, so keep the manual export route available throughout migration.

## Local architecture checkpoint

The TypeScript save queue serialises inspection writes and skips superseded pending edits. The typed catalog handles customers, linked properties, reusable observation templates and price-book rows. The existing file-based JavaScript UI loads compiled classic scripts from dist. This allows incremental migration without requiring a local server. The IndexedDB v2 upgrade adds one store and preserves existing inspections. Full exports and restores span both stores atomically. See README.md for rollback.

Directory edits are manual saves. Visits and estimate lines copy values. Sales documents freeze values and keep a local acceptance and payment history. Restores preserve them as archived copies. No new fields are required on legacy records.

## Interface checkpoint

The inspection log combines status filters, search and sorting. A charcoal and orange palette, local Manrope font, illustrated power lines in `gridline.svg` and property icons carry across screen sizes. The phone layout keeps navigation within thumb reach. Print views omit navigation and artwork. Include the font and illustration in the shell cache when rebuilding. No data migration is needed.

## Loopback pilot checkpoint

- The browser uses a generated, content-versioned service worker shell. No team or model responses are cached. File and HTTP origins have separate databases. Migrate via version 3 export and copy restore. Never serve the repository root directly.
- Node 26 and SQLite let us exercise a real local HTTP boundary without Docker or a managed service. This is a pilot adapter. Production still needs deployment, managed identity and tenant policies, PostgreSQL migration, protected object storage and independent recovery drills.
- Team accounts use session tokens in memory. An IndexedDB outbox holds explicitly submitted snapshots and base versions by account. The server rejects stale submissions and records one internal decision per immutable revision. Signed-in reconnect retries are idempotent. This is snapshot handover, not automatic synchronisation of all device records. Local data is profile-wide and must be isolated before live use.
- The service rotates two encrypted snapshots with a local key. The operational database remains plaintext. The service is bound to 127.0.0.1. See README.md for recovery. Plan events are simulations, with live charging and entitlement reconciliation outstanding.
- Optional on-device wording assistance is disabled by default. It requires a user action and human review. It must not make technical determinations. The interpreter, model and test fixture are independent of the application build.
- Before release, address shared-device protection, remote cursor-based sync and deletion conflicts, offsite backups, reliable notification delivery, accessibility and field testing. Practitioner verification still gates formal certification. No live payment, regulatory or third-party messaging integration has been authorised.
