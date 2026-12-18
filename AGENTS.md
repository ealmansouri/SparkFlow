# Working on SparkFlow

**Never start a development server unless the user explicitly asks you to.** This includes preview servers and tools or tests that launch one indirectly. The file-based workflow and `npm test` need no server. `npm run local` and `npm run test:hosted` start loopback servers, so only run them when explicitly authorised.

## Start each session

1. Read [README.md](README.md) for current behaviour and [context.md](context.md) for product goals, proposed architecture and roadmap. Inspect the relevant implementation, tests and working tree before editing. Preserve existing user work, including untracked files.
2. Follow the user's task. The roadmap guides sequencing. It does not authorise a rewrite, deployment, paid services or uploading local records.
3. Keep the prototype usable from `index.html` in Edge with local assets until an explicit migration. Keep changes small enough to verify and roll back independently.

## Protect field work

- Use fictitious data. Keep real records, exported backups, personal data and secrets out of source control, fixtures and logs.
- Preserve offline editing. Show local success only after transaction completion. Keep failed edits recoverable, surface errors and block silent overwrites. Check revisions inside the write transaction. Never resolve concurrent edits by timestamp alone.
- For schema changes, document the migration and recovery path. Test existing records and version 1 backup imports. Never clear a database to fix an upgrade. Validate imports before writing, escape user content in HTML and preserve the original on failure.
- Repeat visits start with fresh inspection results. Editing reviewed work reopens a draft. Local review flags carry no approval authority. Never infer electrical safety or invent certificate requirements. Follow the practitioner review gate in context.md.
- Use UK English, unambiguous UK dates and GBP. Preserve calendar dates without timezone shifts and calculate money in integer pence. Support narrow screens, labelled inputs, keyboard navigation and clear save feedback.

## Verify and hand over

- With Node.js and Edge installed, run `npm ci` on a fresh checkout, then `npm test` for behaviour changes. Edit TypeScript in `src`, rebuild with `npm run build` and include generated `dist` scripts. Rebuild after changing any shell asset to regenerate `dist/precache.js`. The current suite builds first and opens a file URL in a disposable offline Edge context. Check the scripts again if tooling changes.
- Add regression coverage for changed behaviour. For persistence work, exercise reload, write failure, conflicts and restore. For UI work, check phone and desktop layouts and affected print views. Use file-based checks unless the user explicitly requests a server.
- Keep README.md accurate for users. Update context.md when a milestone lands, a decision changes or a risk is resolved. Record the reason and migration impact of major architecture changes. Keep these instructions aligned with actual commands.
- Report changes, checks run, skipped checks and remaining risks. Distinguish planned capabilities from verified behaviour.
