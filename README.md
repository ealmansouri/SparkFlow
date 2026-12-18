# SparkFlow

Local-first prototype for UK electricians preparing inspection notes and remedial estimates. Open **index.html** in Edge on this machine. No server, build or account is needed. On a new checkout run `npm ci` first to install the local icon library and test tooling.

## First run

1. Open a fictitious inspection to create an editable copy, or choose **New inspection**. Sample rows are visible only when the database is empty.
2. Enter the property, client, inspector, scope and date. Record circuit notes and observations. Add a proposed action and price in pounds to each observation for an estimate.
3. In **Review**, add the client summary. Select **Report** or **Estimate** then **Print / Save PDF**. Review flags are local organisational labels only. Editing a reviewed record reopens the draft.
4. Choose **Properties** to start another visit with the same contact and address. Previous measurements never carry over.
5. Choose **Backups** to export all records. Restoring adds copies as new drafts, including duplicates if you restore twice.

## Data boundaries

Use fictitious data for evaluation. The browser stores records in IndexedDB in the current profile. File URL storage behaviour varies across browsers. Export before moving or renaming the project, clearing browser data or switching profiles. Backups are unencrypted JSON. No server, accounts, cloud sync, authentication or scheduled backups are included.

## Recovering work

SparkFlow temporarily stores each pending edit in unencrypted localStorage before saving to IndexedDB. On reopening the same file in the same Edge profile, look for **Recovered** in Inspections. Recovered work becomes a separate draft, preserving the original. Other open tabs keep control of their own pending edits.

- **Save failed** — Check storage and try **Retry save**. Wait for **Saved locally**. If recovery is incomplete, free space without clearing browser data and reopen SparkFlow.
- **Edit conflict** — Close the affected tab and reopen SparkFlow to recover its changes. Compare the two versions manually.
- **Automatic recovery unavailable** — Choose **Download draft** before leaving. Verify the download and use **Backups → Restore copies** if needed. Check for an automatic copy first to avoid duplicates.
- Recovery is best effort. Full or blocked storage, clearing browser data, private sessions and sudden device failure can lose pending changes. Continue exporting regular backups.
- **Export JSON** reads all committed inspections from storage, including changes saved by other tabs. It cannot include unsaved edits in another tab. Keep all downloads private. A failed restore leaves the existing records intact.

## Engineering

- index.html and style.css provide the responsive shell and print layout.
- app.js owns the screens, draft flow, estimates and file handling.
- backup.js validates version 1 imports and creates draft copies. fixtures/v1.json is a fictitious compatibility sample.
- storage.js implements IndexedDB transactions and optimistic revision checks.
- Run `npm test` with Node.js and Microsoft Edge installed. Tests use a disposable offline browser context with fictitious records.

## Scope before live use

This is a note-taking prototype. It does not produce an official EICR or determine electrical safety. Have a qualified UK practitioner review the required structured schedules, certificate layouts, approval process and current standards before developing formal certification. Plan protected storage, restore testing, version history and individual reviewer accounts before handling live customer data. Invoicing, notifications, photos and shared access remain future work.
