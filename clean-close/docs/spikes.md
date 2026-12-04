# Day-one data spikes (4 Dec 2026)

Site: a Codegeist developer site (Jira, JSM, Confluence).

## 1. JSM change approvals ✅ readable
- `GET /rest/servicedeskapi/request/{key}/approval` returns each approval step with `name`, `finalDecision`
  (approved / declined / pending), `completedDate`, and per-approver `approverDecision`.
- Seeded data: 632 `[System] Change` and ~8k `[System] Incident` work items (projects ITO, ITS, …).
  Example: ITO-9599 "Upgrade BigApp for new widget": approved by Mitch Davis on 2025-05-04.
- Useful change fields: Change type `customfield_10005`, Change risk `customfield_10006`,
  Planned start/end `customfield_10045/10046`, Approvers `customfield_10003`, Approvals `customfield_10026`.
- **Gap:** "Affected services" (`customfield_10039`, JSM service-entity field) is empty on every seeded
  item we read. Our seeder must create services and set this field, or the systems map has to key
  off something else (component, label).

## 2. Teamwork Graph API ⚠️ works, but not proven with data yet
- Endpoint `POST /gateway/api/graphql/twg`. It needs (a) an operation name shaped `company_operation`
  (we use `cleanclose_*`) and (b) the `X-Query-Context: ari:cloud:platform::site/{cloudId}` header.
  Forge's `requestTeamworkGraph` presumably adds (b) itself; still to confirm.
- Work item ARI: `ari:cloud:jira:{cloudId}:issue/{issueId}`.
- **Curated queries need no registration**: `jiraWorkItemLinkedExternalDeployments`,
  `jiraWorkItemLinkedExternalPullRequests`, `jiraWorkItemDevelopmentArtifacts`,
  `atlassianUserPullRequests`, `atlassianUserInTeams`, `atlassianTeamMembers`, … At most 25 per page.
- Incident → service needs a **persisted Cypher query** (`JSM incident links external service`),
  registered via TWG Labs or `POST /gateway/api/twg/cypher-queries`. Raw Cypher is closed to new apps.
- **PR approvals ARE exposed:** `ExternalPullRequest.reviewers { approvalStatus user }`.
  This resolves the concept's open question: segregation of duties can use PR approvals directly,
  with JSM approvals for change requests.
- `ExternalDeployment`: `state, createdAt, lastUpdatedAt, environment { type displayName }, author, pipeline, url`.
- Scopes we will need: `read:graph:issue:jira`, `read:graph:deployment:external`,
  `read:graph:pull-request:external`, `read:graph:commit:external`, `read:graph:service:external`,
  `read:graph:user:atlassian`, `read:graph:team:atlassian`. A missing scope returns **empty, not an error**.
- Calls always run **as the user**; there is no asApp. Scheduled sweeps can't read the graph, so graph
  reads have to happen in user-triggered resolvers (cockpit/panel load) or via `asUser` where available.
  **Design impact; see below.**
- Session-cookie calls from the browser returned empty edges for everything, even "assigned work items".
  That's consistent with having no app scopes, so the real test must run inside the app.

## 3. Deployments / PRs on the dev site ❌ none
- JQL `development[...]` counts were non-zero (stale index), but `/rest/dev-status` reports 0 PRs,
  builds, deployments and repos for those issues. The site has **no connected code tool**.
- To get real graph data we must connect a repo (GitHub for Jira or Bitbucket) and push a few
  commits, PRs and deployments that reference work-item keys.

## Decisions this forces
1. **Real dev data:** connect a small GitHub repo with Actions deploying to "staging"/"production"
   environments, with commit messages referencing finance-mapped work items.
2. **Graph reads run as the user.** The 5-minute `deploy-sweep` in the concept can't call the graph.
   Options: read the graph when the cockpit/panel loads and cache the results in Forge SQL; and/or use
   Jira product events (`avi:jira:...`) plus JSM approvals (asApp REST) for the background rules.
3. **Services:** create JSM services in the seeder and set "Affected services" on incidents and changes.

## Update: real dev data connected (4 Dec, later)
- GitHub repo `Aumshah45/kitepoint-billing` (private) is connected through **GitHub for Atlassian** (the new
  name for GitHub for Jira; it feeds the Teamwork Graph). Jira project **BILL** (Kitepoint Billing).
- Story pushed, each merge deploying to staging → production via GitHub Actions environments:
  - PR #1 `BILL-1` annual-plan discount: merged **without review** (self-merge; one GitHub account).
  - `BILL-2` proration fix: committed **straight to main**, no PR: the "unapproved change" case.
  - PR #2 `BILL-4` export idempotency hotfix (fixes BILL-3): merged without review.
- Jira dev-status confirms commits, PRs, builds and production deployments on BILL-1/2/4.
- App v3.0.0 adds graph scopes (`read:graph:issue:jira`, `deployment:external`, `pull-request:external`,
  `user:atlassian`) and a panel probe (`getEngineeringLinks`) that reads deployments and PRs for the
  open work item as the user. **Verified 4 Dec:** BILL-1 shows 2 deployments (staging, production, SUCCESSFUL) and 1 PR from the graph. The PR line was clipped in the panel (likely iframe height).
- To demo an *approved* PR (segregation of duties satisfied), we need a second GitHub account
  (e.g. a teammate) as a reviewer; GitHub doesn't let authors approve their own PRs.
