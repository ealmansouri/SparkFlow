# SparkFlow

Local-first prototype for UK electricians preparing inspection notes and remedial estimates. Open **index.html** in Edge on this machine. File mode needs no server, build or account. Team and optional writing tools require the loopback pilot below. On a new checkout run `npm ci` first to install the local icon library and test tooling.

## First run

1. Open a fictitious inspection to create an editable copy, or choose **New inspection**. Sample rows are visible only when the database is empty.
2. Enter the property, client, inspector, scope and date. Record circuit notes and observations. Add a proposed action and price in pounds to each observation for an estimate.
3. In **Review**, add the client summary. Select **Report** or **Estimate** then **Print / Save PDF**. Review flags are local organisational labels only. Editing a reviewed record reopens the draft.
4. Choose **Properties** to start another visit with the same contact and address. Previous measurements never carry over.
5. Choose **Backups** to export all records. Restoring adds copies as new drafts, including duplicates if you restore twice.

## Finding an inspection

Use the status tabs to filter the inspection log. Press `/` to search by address, postcode or client. Use the sort control beside search to order by last update, inspection date or address. **Resume draft** opens the most recently edited draft.

On phones, navigation sits at the bottom. **Inspect**, **Sites** and **Clients** open Inspections, Properties and Customers. The save indicator stays at the top, with a shortcut when visits are due.

## Field work and sales

- Enter circuit details and readings exactly as measured. Optional labelled fields preserve your text. SparkFlow makes no safety judgement.
- Attach a photo and caption to each observation. The app resizes to at most 1,280 pixels on the long edge and re-encodes as JPEG. Source files are limited to 15 MB and combined encoded photos to 2,000,000 characters per inspection. Keep originals separately.
- **Visits** lists next inspection dates. The dashboard counts visits through the next 30 days including overdue entries. Import a calendar file for a one-day alert. Updating the app date does not change an imported calendar automatically.
- Under **Review → Quotations & invoices**, enter supplier details and terms. A quotation freezes the client, site, terms and priced work. Unpriced notes without work are excluded. No VAT breakdown is calculated. Record acceptance only after receiving it, then create an invoice and record payment manually. Neither documents nor messages are sent.
- **Sales** opens saved documents and shows amounts by stage. **Print / Save PDF** uses the browser print dialogue. Inspections with original quotations are protected from deletion. Restored documents are labelled reference copies and excluded from totals.

## Installable local pilot

Use Node.js 26.13.1 (tested), Edge and fictitious data. After `npm ci`, run `npm run build` then `npm run local`. Open [the local workspace](http://127.0.0.1:4173/) and use Edge's install option. The first load needs the service. The service worker caches the shell for offline launch. Close all app windows to pick up a new build. Stop the process with Ctrl+C.

File mode and loopback have **different storage**. Use Backups to move a copy between them. Keep the original profile. This service only listens on the same machine and must not be exposed publicly.

1. In **Team**, register with a lowercase username and a new test passphrase of 12 or more characters. A blank invite starts a new firm. Owners generate single-use invitations valid for an hour. Use separate Edge profiles for different people.
2. Sign in before working offline. In **Review**, choose **Submit to team** to queue an explicit snapshot of site details, scope, readings, observations, prices, photos and summary. The directory and sales history stay local. Submissions retry on reconnect or opening Team after sign-in. Pending drafts can be downloaded. Changes after submission require another submission.
3. Open **Team → View** to inspect a version. A different owner or supervisor may approve or return the latest version once. This decision applies to notes only. Copy to local drafts to revise. If another revision wins, download the pending snapshot or submit it separately.
4. Owners can simulate plan state and seat limits in **Test plan**. No payment processor is connected. The three-seat trial is illustrative. Past due and cancelled workspaces retain read access.
5. Optional wording assistance uses [Ollama generation](https://docs.ollama.com/api/generate) on this machine only. With Ollama already running locally and `qwen3.5:9b` installed, set `$env:SPARKFLOW_AI = "1"` in PowerShell before starting the pilot. Choose **Review wording → Suggest wording** on a note or summary. Only that text is submitted, up to 1,500 characters. Check the suggestion carefully before applying. It can change meaning. No model is downloaded by the app.

Sign-in is held in memory, expires after eight hours and must be repeated after relaunch. **Local data remains accessible to anyone with the browser profile**, including after signing out. There is no password reset or managed device protection.

## Team backup and recovery

The pilot stores plaintext SQLite data under `$HOME/.sparkflow-pilot` outside this repository. It rotates encrypted snapshots after successful team writes (`team.enc` and `previous.enc`). These contain shared service data only. The local key `backup.key` sits beside them, so this is not protection against loss of the machine. Keep independent protected copies of the key and backups. Continue exporting local work separately.

To test recovery, stop the service, preserve the original files and run the following from the project folder. The command verifies authentication and database integrity and refuses to overwrite an existing destination.

```powershell
$folder = Join-Path $HOME '.sparkflow-pilot'
node server/vault.cjs "$folder/team.enc" "$folder/backup.key" "$folder/restored.sqlite"
```

Use a verified copy as `team.sqlite` in a clean pilot folder with the matching key. Preserve the old folder for rollback. A restore rolls back all team activity after the backup, including invitations and reviews.

## Customers and reusable work

- In **Customers**, save a customer and link one or more properties. Choose **New inspection** beside a saved property to copy its address and customer name. Directory changes leave earlier inspection details untouched. The previous visits list still works independently.
- In **Library**, create reusable observations with optional work and prices, or add standalone work and prices to the price book. Use pounds and up to two decimal places.
- On **Observations**, select a library item and choose **Add to inspection**. To price an existing observation, select a price at the top and choose **Apply selected price** on the observation. Confirm the replacement of work and price. Notes stay intact.
- Customer, property and library forms require **Save**. Automatic recovery covers inspection edits only. Reload after other tabs change the directory.

## Upgrading and backups

Export before upgrading and close older tabs. Opening the new version adds an IndexedDB catalog store without rewriting inspections. Earlier inspection addresses remain under previous visits. No customer identities are inferred from names.

Full JSON exports now use version 3 for photos, measurements and commercial snapshots. Versions 1, 2 and 3 restore as copies. IndexedDB stays at v2. Before rolling back, export v3 and keep this version available to read it. Older builds cannot import v3. Customer links are remapped within the imported batch. If an upgrade fails, keep the original profile intact, close other tabs and retry. To roll back, use a separate profile and an export compatible with the target build. The first v1-only build cannot open the upgraded database or import v2 or v3 files.

## Data boundaries

Use fictitious data for evaluation. The browser stores records in IndexedDB in the current profile. File URL storage behaviour varies across browsers. Export before moving or renaming the project, clearing browser data or switching profiles. Backups are unencrypted JSON. File mode has no server or sign-in. Cloud sync and off-device backups are unavailable.

## Recovering work

SparkFlow temporarily stores each pending edit in unencrypted localStorage before saving to IndexedDB. On reopening the same file in the same Edge profile, look for **Recovered** in Inspections. Recovered work becomes a separate draft, preserving the original. Other open tabs keep control of their own pending edits.

- **Save failed** — Check storage and try **Retry save**. Wait for **Saved locally**. If recovery is incomplete, free space without clearing browser data and reopen SparkFlow.
- **Edit conflict** — Close the affected tab and reopen SparkFlow to recover its changes. Compare the two versions manually.
- **Automatic recovery unavailable** — Choose **Download draft** before leaving. Verify the download and use **Backups → Restore copies** if needed. Check for an automatic copy first to avoid duplicates.
- Recovery is best effort. Full or blocked storage, clearing browser data, private sessions and sudden device failure can lose pending changes. Continue exporting regular backups.
- **Export JSON** reads all committed inspections and catalog entries from storage, including changes saved by other tabs. It cannot include unsaved edits in another tab. Keep all downloads private. A failed restore leaves the existing records intact.

## Engineering

- index.html and style.css provide the responsive shell and print layout.
- app.js owns the screens, draft flow, estimates and file handling.
- backup.js validates inspection imports and creates draft copies. fixtures/v1.json is a fictitious compatibility sample.
- directory.js renders the directory and library. src/catalog.ts validates entries, prices and imported links. src/save-queue.ts coordinates inspection writes and recovery.
- Run `npm run build` after TypeScript edits. Keep generated dist scripts with the source for file-based use. `npm test` builds before testing. Rebuild after shell changes too, as the build refreshes dist/precache.js.
- storage.js implements IndexedDB transactions and optimistic revision checks.
- Run `npm test` with Node.js and Microsoft Edge installed. Tests use disposable offline browser contexts with fictitious records. `npm run test:hosted` separately runs loopback tests on temporary ports and stops the servers.

## Scope before live use

This is a note-taking prototype. It does not produce an official EICR or determine electrical safety. Have a qualified UK practitioner review the required structured schedules, certificate layouts, approval process and current standards before developing formal certification. Plan protected storage, restore testing, version history and individual reviewer accounts before handling live customer data. Live payments, remote delivery, production identity, off-device sync and formal certification remain future work.
