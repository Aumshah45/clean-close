# Clean Close

**The month-end close that knows what engineering just did.**

Clean Close is a Forge app for Jira, with Confluence and Rovo. It watches the engineering work behind a company's money systems: incidents, bugs, pull requests, builds and deployments. It tells finance which close tasks are at risk while the close is still running. It also records the change-control evidence auditors ask for, as it happens.

- **Install:** [Install Clean Close](https://developer.atlassian.com/console/install/0ee1d3ef-90e4-4b2f-bf44-1151ec92db6a?signature=AYABeELp9hpR4YnWuZDhzTQu63gAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB4npCE0%2FxnJlu4EI0iTcc2AAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFb%2B%2FUFJW%2FNT0qcPawIBEIA7fttWKOtengqd5wllhqVpa%2BhK2ot3Hvcm1BcveBXNE1SZRO0QOgIXP5VSJ39xlvWbFVy%2Ba2eGy4TssFwAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGiwBct1lfv4LUIkqFRqICUAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM282OB12XHbosR2V%2FAgEQgDskcxwXVaGGoVQJtnbge%2FHjgeEmHtnPGFWiOJU9OOzzFXbzmLTGpFHdK5v34i%2BronprVCWiDtklBFynwgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc%2BurILfcaeCn0NcMwQQLA4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAz6wNSq52R0juM6FGwCARCAOz8M6gbxRAYSqlWQcRa4%2Bo%2BDizWmGi9Cuj7ob0tHzUNIC86vfJkqhKocD3gfDkLJ1ob%2FSMtU0D3ZOGcFAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAJVKau7DdSvUFJDY7nCZf3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKhPM0bMjCfzGM0%2FB58JC6F5GxNH0wXViEV%2BsRO3c34hediSa%2BFKjzozBX2I99t0Qcf8lleKOShjYAvH9Gi6klLO8g%3D&product=confluence&product=jira) (Jira and Confluence)
- **Privacy:** [PRIVACY.md](PRIVACY.md) · **Support:** [GitHub Issues](https://github.com/Aumshah45/clean-close/issues)
- **Demo video:** `<YouTube link, added at submission>`
- **Built for:** Codegeist 2026, Apps for Business Teams (finance). It qualifies for the Rovo Agents and Teamwork Graph bonus prizes.

---

## The problem

Every month, finance closes the books. Each close task depends on systems that engineering owns, such as billing, payments and the revenue sync. Today, finance finds out late:

- **The close learns late.** An incident in the billing export or a rounding bug in proration shows up days later as a reconciliation that won't match. Engineering knew on day one.
- **Finance chases engineering by chat.** "How many invoices? Which dates? Is a re-run planned?" The same questions get asked again every month, in DMs.
- **Change-control evidence is rebuilt by hand.** For SOX and ITGC audits, someone exports deployments, matches them to approvals and screenshots pull requests weeks after the fact. Changes shipped during the close freeze without sign-off surface at audit time, not when they ship.

Clean Close is for **controllers, close owners and the engineers they depend on**, in companies that run their close and their engineering in Atlassian.

## What it does

| Surface | Where | What you get |
|---|---|---|
| **Close cockpit** | A page in the finance close project | Every close task with its risk status and the reasons behind it. A list of every production change to a financial system during the close, with its control exceptions. Evidence packs. |
| **Clean Close panel** | On every Jira work item | On an incident or bug: which close areas it threatens, plus a short impact form for engineering. On a change: approvals, tests, deployment, freeze status and a **Sign off this change** button for the controller. On a close task: what engineering is doing to that number. |
| **Evidence packs** | Confluence page plus a hashed snapshot | A close memo and the ITGC change list for the period. The pack is frozen and hashed with SHA-256, and can be re-verified from the cockpit. |
| **Clean Close agent** | Rovo chat | "What's threatening this month's close?", "Which changes still need controller sign-off?", "Draft the controller's close-risk summary", "Does this work item affect the close?", "Publish this close's evidence pack". |
| **Setup** | Jira settings → Apps → Clean Close setup | One-click demo company, close calendar, financial-systems map and a tamper-evident audit trail. |

### How it decides

Clean Close uses **fixed, unit-tested rules, not AI judgement**. Rovo explains the results; it never changes them.

**Close risk**

| Rule | Result |
|---|---|
| An incident on a financially significant service | The close tasks that depend on that service turn *Possible misstatement* or *At risk*, and engineering gets an impact question. |
| A bug on a financially significant service | Same as above. |

**Change controls (ITGC)**, for every production deployment of a change to a financially significant service:

| Check | Exception |
|---|---|
| No independent approval | *No approval on record* |
| Author approved their own change | *Self-approved* (segregation of duties) |
| No passing test run before production | *No passing tests before production* |
| Deployed before it was approved | *Deployed before approval* (a controller's later sign-off is recorded as a low-severity *Retrospective controller approval*) |
| Shipped during the close freeze without a controller | *Close freeze: no controller sign-off* |
| Emergency change | Retrospective approval due within N days, then *overdue* |
| Reviewer's account isn't linked to Atlassian | Low-severity note: independence can't be verified |

**Ground rules.** Clean Close never reads ledger amounts and never claims a control is effective. It shows what engineering did to the systems behind the numbers, and the evidence for each change. Auditors still test.

### Where the data comes from

- **Jira:** incidents (Jira Service Management or labelled work items), bugs, close tasks and engineering work, read through product triggers and the REST API.
- **Teamwork Graph:** the pull requests, reviewers, builds and deployments linked to each engineering work item (`jiraWorkItemLinkedExternalDeployments`, `jiraWorkItemLinkedExternalPullRequests`, `jiraWorkItemDevelopmentArtifacts`). Whatever dev tool feeds Jira, whether GitHub, Bitbucket, GitLab or a CI system, Clean Close reads it the same way.
- **Forge SQL:** the systems map, close calendar, findings, impact answers, evaluated changes, sign-offs, evidence packs and a hash-chained audit trail.
- **Confluence:** evidence pack pages, created as the signed-in user.

Clean Close makes no calls to outside services; everything stays inside Forge and the site's own Atlassian apps.

---

## Install and try it (judges)

About **5 minutes**. You need a Jira Cloud site where you are a **Jira admin**, with Jira Software. Confluence and Rovo are optional, but they unlock evidence pages and the agent. Clean Close creates its own demo projects, so you don't need any existing data.

### 1. Install

1. Open the [installation link](https://developer.atlassian.com/console/install/0ee1d3ef-90e4-4b2f-bf44-1151ec92db6a?signature=AYABeELp9hpR4YnWuZDhzTQu63gAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB4npCE0%2FxnJlu4EI0iTcc2AAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFb%2B%2FUFJW%2FNT0qcPawIBEIA7fttWKOtengqd5wllhqVpa%2BhK2ot3Hvcm1BcveBXNE1SZRO0QOgIXP5VSJ39xlvWbFVy%2Ba2eGy4TssFwAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGiwBct1lfv4LUIkqFRqICUAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM282OB12XHbosR2V%2FAgEQgDskcxwXVaGGoVQJtnbge%2FHjgeEmHtnPGFWiOJU9OOzzFXbzmLTGpFHdK5v34i%2BronprVCWiDtklBFynwgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc%2BurILfcaeCn0NcMwQQLA4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAz6wNSq52R0juM6FGwCARCAOz8M6gbxRAYSqlWQcRa4%2Bo%2BDizWmGi9Cuj7ob0tHzUNIC86vfJkqhKocD3gfDkLJ1ob%2FSMtU0D3ZOGcFAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAJVKau7DdSvUFJDY7nCZf3%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKhPM0bMjCfzGM0%2FB58JC6F5GxNH0wXViEV%2BsRO3c34hediSa%2BFKjzozBX2I99t0Qcf8lleKOShjYAvH9Gi6klLO8g%3D&product=confluence&product=jira) and pick your site. Install into **Jira**.
2. Optional, for evidence pack pages: open the link again and install into **Confluence** on the same site.
3. The first time you open a Clean Close screen, Jira may show **Allow access**. Click it and accept; it's a one-time consent for the app to act as you. The Clean Close screens and the agent all need this.

### 2. Load the demo company

1. Go to **Jira settings (⚙) → Apps → Clean Close setup**.
2. Leave the project keys as **FIN** (finance close) and **BILL** (billing engineering). If either key is already used on your site for something else, type new ones, for example **KPF** and **KPB**.
3. Click **Load demo data**. It takes about 30 seconds and logs each step.

This loads *Kitepoint Analytics*, a fictional SaaS company:

- a systems map: Billing, Payments, Usage pipeline and Revenue sync are financially significant; Auth isn't;
- a **finance close project** with 7 close tasks;
- a **billing engineering project** with 6 work items;
- a billing **incident**;
- sample **pull requests, builds and deployments**, labelled `(sample)` and linked to `example.com`. Clean Close pushes these through Jira's DevOps APIs, the same way GitHub or Bitbucket would, so they reach the Teamwork Graph and the real code path reads them back.

**You become the controller**, so you can sign off changes.

The demo is safe to run again. **Clear Clean Close data** removes only Clean Close's own records; Jira projects and work items stay. Demo-created work items carry the label `clean-close-demo`.

### 3. Walk through it

**A. The close knows.** Open the finance project (**FIN**) and choose **Clean Close** in the project's navigation.

- Three of seven close tasks show **Possible misstatement**: Revenue reconciliation, AR aging and Deferred revenue roll-forward.
- The cause is the billing incident and two billing bugs, each "awaiting engineering's answer".
- Below, **Changes to financial systems** lists the billing changes. Those shipped during the close have **HIGH** exceptions: *No approval on record*, *Close freeze: no controller sign-off*.

**B. Engineering answers once, in the right place.** Open the incident, or **BILL-3** ("Billing export duplicates line items on retry").

1. Open the **Clean Close** panel. If it isn't already showing, use the work item's app button (**View app actions → Clean Close**).
2. Fill in the impact form: records affected, dates and whether a correction is planned.
3. Go back to the cockpit. The answer now appears on finance's close task, in one line.

**C. The freeze.** Open **BILL-1** ("Add annual-plan discount to invoice calculation").

1. The panel shows the pull request, its missing approval, the passing build, the production deployment during the close, and why it breaks the freeze.
2. Click **Sign off this change**.
3. The high-severity freeze exception clears. The late approval is recorded as a low-severity *Retrospective controller approval*, not hidden.

Then open **BILL-6**, which was reviewed and shipped before the close. It's clean apart from a low note: its reviewer's account isn't linked to Atlassian, so independence can't be checked.

**D. Ask the agent.** Click **Ask Rovo**, open the agent picker and choose **Clean Close**. Try the starters. Every answer cites work item keys and quotes the rule results exactly. "Does this work item affect the close?" uses the work item you have open.

**E. Freeze the evidence.**

1. At the bottom of the cockpit, under **Evidence pack**, choose a Confluence space and click **Generate evidence pack**.
2. Open the page. It has a summary, the close memo, and the ITGC change list with approvals (as @mentions), tests, deployments, segregation of duties and exceptions. It also shows the SHA-256 hash of the snapshot.
3. Click **Verify** in the cockpit. Clean Close recomputes the hash from the stored snapshot.

You can also ask the agent to "Publish this close's evidence pack". Rovo asks you to confirm before it creates anything.

### Good to know

- **Close calendar.** The close runs from 2 working days before month end through working day 5. During judging, the December 2026 close runs until 7 January 2027 and the January 2027 close starts on 28 January.
  - **Outside a close:** the cockpit shows the most recent close and says no close is running.
  - **To move the demo:** click **Reload demo data** to move the sample engineering activity into whichever close is current.
- **Incidents.** If your site has a Jira Service Management project with key **ITO** (as Codegeist developer sites do), the demo incident is created there as a real Incident. Otherwise it's a labelled work item in the engineering project.
- **Two Clean Close agents.** If you installed into both Jira and Confluence, Rovo lists Clean Close once per installation. Either works.
- **What gets written to your site:**
  - two projects and their work items;
  - one incident;
  - an impact-question comment on each incident or bug that matters to the close;
  - sample dev data on the demo work items only;
  - evidence pack pages, only when you generate them.

---

## How it's built

```
 Jira triggers (incidents, bugs) ─┐
 Teamwork Graph (PRs, reviewers, ─┼─► rules engine (pure JS, unit-tested) ─► Forge SQL
   builds, deployments)           │      close risk · change controls          findings · changes · sign-offs
 Controller sign-offs ────────────┘      impact questions · audit chain        packs · hash-chained events
                                                     │
        ┌──────────────────┬─────────────────────────┼────────────────────┐
   Close cockpit      Work item panel         Evidence packs          Rovo agent
   (jira:projectPage) (jira:issuePanel)       (Confluence page +      (rovo:agent, 3 GET
                                               SHA-256 snapshot)       + 1 CREATE action)
```

- **Forge modules:**
  - `jira:projectPage`, `jira:issuePanel` and `jira:adminPage` (one Custom UI resource in React and Vite);
  - `rovo:agent` and four `action`s;
  - two `trigger`s;
  - `sql`;
  - three `devops:*InfoProvider` modules, used only to push the demo's sample data.
- **Runtime:** Node.js 24 on arm64, **Runs on Atlassian eligible**. No egress, no external storage and no third-party AI. Rovo writes the prose, and the engine decides the facts.
- **Engine:** in `clean-close/src/engine/`, with no Forge imports.
  - calendar: working days and close windows;
  - systems map;
  - rules;
  - impact questions;
  - audit hash chain;
  - evidence pack builder and renderer.
- **Teamwork Graph:** read as the signed-in user, with retries for transient errors. Reviewers from dev tools whose accounts aren't linked to Atlassian are still counted, with an "unverified" note.
- **Tamper evidence:** every finding, impact question, sign-off and evidence pack is appended to an audit trail. Each event's hash covers the previous one. Evidence packs record the chain head and their own snapshot hash.

### Project layout

```
clean-close/
  manifest.yml          Forge modules and scopes
  src/index.js          resolver, triggers, Rovo action handlers
  src/service.js        operations: evaluate, cockpit, panel, sign-off, seeder, evidence packs
  src/graph.js          Teamwork Graph queries
  src/assemble.js       Jira and graph data → engine inputs
  src/engine/           pure rules engine (unit-tested)
  src/db/               Forge SQL schema (append-only migrations) and repository
  src/rovo.js           Rovo actions
  src/confluence.js     evidence pack publishing
  src/devdata.js        demo sample data via Jira's DevOps APIs
  static/ui/            Custom UI: cockpit, panel, setup
  static/rovo/prompt.txt  agent instructions
  test/                 node:test suites
```

### Develop

You need Node.js 22 or 24 and the Forge CLI (`npm install -g @forge/cli`).

```bash
cd clean-close && npm install && npm --prefix static/ui install
```

```bash
npm test
```

```bash
npm run deploy
```

```bash
forge install --site <your-site>.atlassian.net --product jira -e development
```

```bash
forge install --site <your-site>.atlassian.net --product confluence -e development
```

After any scope change, redeploy and run `forge install --upgrade` for each product.

## Scopes and why

| Scope | Why |
|---|---|
| `read:jira-work`, `write:jira-work` | Read incidents, bugs and close tasks. Post impact questions. The demo creates work items. |
| `manage:jira-project`, `manage:jira-configuration` | The demo creates the finance and engineering projects. |
| `write:dev-info:jira`, `write:build-info:jira`, `write:deployment-info:jira` | The demo pushes sample pull requests, builds and deployments. |
| `read:graph:*` (issue, deployment, pull-request, build, commit, branch, repository, user) | Read engineering evidence from the Teamwork Graph. |
| `read:space:confluence`, `write:page:confluence` | List spaces and publish evidence pack pages, as the signed-in user. |
