/**
 * Turns raw Jira + Teamwork Graph data into the shapes the engine evaluates.
 * Pure functions, so they're unit-testable without Forge.
 */
import { resolveServices } from './engine/systems.js';

const lower = (s) => String(s ?? '').toLowerCase();

/** Services a work item touches: its labels/components, plus its project key. */
export function servicesForIssue(map, issue) {
  return resolveServices(map, {
    labels: issue.fields?.labels ?? [],
    components: (issue.fields?.components ?? []).map((c) => c.name),
    serviceKeys: [],
    repositories: [issue.fields?.project?.key].filter(Boolean),
  });
}

/** Engine input for an incident or bug. */
export function workItemFromIssue(map, issue, type) {
  const done = issue.fields?.status?.statusCategory?.key === 'done';
  return {
    key: issue.key,
    type,
    serviceKeys: servicesForIssue(map, issue),
    status: done ? 'resolved' : 'open',
    createdAt: issue.fields?.created,
    resolvedAt: issue.fields?.resolutiondate ?? undefined,
    title: issue.fields?.summary,
  };
}

/**
 * A change, as the engine sees it, for one engineering work item.
 * - author: the PR author, else whoever triggered the first deployment
 * - approvals: PR reviewers marked APPROVED, plus sign-offs recorded in Clean Close
 * - tests: successful builds
 * - deployments: successful deployments, keyed by environment type
 */
export function changeFromWorkItem(map, issue, graph, signoffs = []) {
  const prs = graph.pullRequests ?? [];
  const author = prs[0]?.author?.id ?? graph.deployments?.find((d) => d.author?.id)?.author?.id ?? null;
  const reviewApprovals = prs.flatMap((pr, p) =>
    (pr.reviewers ?? [])
      .filter((r) => r.approvalStatus === 'APPROVED')
      // Reviewers whose dev-tool account isn't linked to an Atlassian account come
      // through without an identity: count the approval, but mark it unverified.
      .map((r, i) =>
        r.user?.id
          ? { userId: r.user.id, name: r.user.name, decision: 'approved', source: 'pull-request', verified: true }
          : { userId: `unlinked:${pr.id ?? p}:${i}`, name: r.user?.name ?? null, decision: 'approved', source: 'pull-request', verified: false }
      )
  );
  const recorded = signoffs.map((s) => ({ userId: s.userId, decision: s.decision, at: s.at, role: s.role, source: 'clean-close' }));
  return {
    ref: issue.key,
    source: prs.length ? 'pull-request' : 'commit',
    title: issue.fields?.summary,
    serviceKeys: servicesForIssue(map, issue),
    authorId: author,
    emergency: (issue.fields?.labels ?? []).includes('emergency-change'),
    approvals: [...reviewApprovals, ...recorded],
    tests: (graph.builds ?? [])
      .filter((b) => lower(b.state) === 'successful')
      .map((b) => ({ ref: b.displayName ?? b.id, status: 'passed', at: b.lastUpdatedAt ?? b.createdAt })),
    deployments: (graph.deployments ?? [])
      .filter((d) => d.state === 'SUCCESSFUL')
      .map((d) => ({ environment: lower(d.environment?.type), at: d.createdAt ?? d.lastUpdatedAt, by: d.author?.id ?? null, url: d.url })),
    pullRequests: prs.map((p) => ({ title: p.title, status: p.status, url: p.url, author: p.author?.name ?? null, reviewers: (p.reviewers ?? []).map((r) => ({ name: r.user?.name ?? 'reviewer not linked to Atlassian', status: r.approvalStatus })) })),
  };
}
