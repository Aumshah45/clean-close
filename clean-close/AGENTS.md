# Clean Close: notes for coding agents

Product spec: `../CONCEPT.md` §7 (kept locally, not in the public repo) and `../README.md`.

## Layout
- `manifest.yml`: Forge modules. Run `forge lint` after every edit.
- `src/index.js`: the single resolver (`handler`) and the lifecycle trigger (`migrate`).
- `src/engine/`: pure, unit-tested rules engine (calendar, systems map, rules, impact questions, audit chain). No Forge imports; keep it that way.
- `src/db/schema.js`: Forge SQL migrations. **Append-only**: never edit a shipped migration; add a new one.
- `static/ui/`: one Custom UI (React + Vite) resource with three entries: `cockpit` (jira:projectPage), `panel` (jira:issuePanel), `setup` (jira:adminPage). Shared code lives in `static/ui/src/shared/`.

## Rules
- The rules engine is deterministic and unit-tested. AI is used only for proposals (systems map, variance candidates), and a human approves them.
- Never read or write ledger amounts. Never claim a control is effective.
- Runs on Atlassian: only Forge SQL and Forge LLMs; no external egress.
- Keep scopes minimal. Redeploy **and** reinstall (`--upgrade`) after a scope change.
- Teamwork Graph: read-only via persisted queries. This app must not also define a `graph:connector`.

## Commands (Node 24 via nvm: `nvm use default`)
- `npm test` runs the engine unit tests (node:test, no dependencies).
- Do NOT add `"type": "module"` to package.json: Forge's bundler then breaks default imports (`new Resolver()` fails).
- `npm run deploy` builds the UI and deploys to the development environment.
- `forge install --non-interactive --upgrade --site <site>.atlassian.net --product jira -e development`
- `forge logs -e development --since 15m`

## Demo seeder (judge sites)
- `Load demo data` runs in phases (`finance`, then `engineering`), then the page calls `refreshDemoChanges`. Each resolver call must stay under Forge's 25 s limit; `refreshChanges` takes a time budget and reports `complete`.
- The app creates missing projects itself (`manage:jira-configuration`); project names get " (KEY)" appended if taken.
- Work items the seeder creates carry the `clean-close-demo` label. Only those get sample PRs/builds/deployments, pushed through the DevOps APIs (`src/devdata.js`, `devops:*InfoProvider` modules). Never push samples onto items with real dev data.
- Sample timestamps are relative to the close in focus, so reloading during judging moves them into the current close.
- Do not set `viewportSize` on the issue panel: it disables auto-resize.
- Reviewers not linked to an Atlassian account come through the graph with `user: null`; they count as approvals with a low `APPROVER_UNVERIFIED` note.

## Evidence packs
- `src/engine/pack.js` (pure, tested): snapshot = close memo + ITGC change list (production deployments only); SHA-256 over canonical JSON; rendered to Confluence storage format.
- Published as the signed-in user via `src/confluence.js` (v2 API, scopes `read:space:confluence`, `write:page:confluence`). The app must also be installed in Confluence: `forge install -p Confluence -s <site> -e development`. Without Confluence the pack is still saved in the `packs` table.
- Every generation creates a new page (frozen record, never updated). The chosen space is remembered in settings `evidenceSpaceId`.
- Full-width page appearance needs an extra props scope; deliberately not requested.
- Installing in both products shows two "Clean Close" agents in Rovo (one per installation).
