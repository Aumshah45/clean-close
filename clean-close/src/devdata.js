/**
 * Sample engineering data for the demo company. On sites with no real dev
 * tools connected (a judge's fresh site), the seeder pushes pull requests,
 * commits, builds and deployments through Jira's DevOps APIs. Jira stores them
 * like data from GitHub or Bitbucket, so the Teamwork Graph reads them the
 * same way and Clean Close's real code path runs unchanged.
 *
 * Everything is labelled as sample data and links to example.com.
 */
import { createHash } from 'node:crypto';
import api, { route } from '@forge/api';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const REPO_URL = 'https://example.com/kitepoint/kitepoint-billing';
const AUTHOR = { name: 'Dev Patel (sample)', email: 'dev.patel@kitepoint.example' };

const sha = (text) => createHash('sha1').update(text).digest('hex');
const iso = (ms) => new Date(ms).toISOString();

/**
 * When each sample event happened, relative to the close in focus.
 * `during: h` = h hours before now (or before the close's last day if it has
 * ended), never earlier than the close start. `before: d` = d days before it.
 */
export function timeline(close, nowIso) {
  const now = Date.parse(nowIso);
  const start = Date.parse(`${close.start}T00:00:00Z`);
  const anchor = close.running ? now : Date.parse(`${close.end}T17:00:00Z`);
  return ({ during, before } = {}) => {
    if (before !== undefined) return start - before * DAY + 14 * HOUR;
    return Math.max(start + 10 * HOUR, anchor - (during ?? 4) * HOUR);
  };
}

/**
 * The three DevOps payloads for a set of demo work items.
 * @param {Array<{key: string, summary: string, dev?: object}>} items
 */
export function buildDevPayloads(items, close, nowIso) {
  const at = timeline(close, nowIso);
  const seq = Date.parse(nowIso);
  const commits = [];
  const pullRequests = [];
  const builds = [];
  const deployments = [];

  items.forEach((item, i) => {
    const { key, summary, dev } = item;
    if (!dev) return;
    const n = i + 1;
    const shippedAt = dev.deploy ? at(dev.deploy) : at({ during: 4 });
    const mergedAt = shippedAt - 2 * HOUR;
    const hash = sha(`${key} ${summary}`);

    commits.push({
      id: hash,
      hash,
      displayId: hash.slice(0, 7),
      message: `${key} ${summary}`,
      author: AUTHOR,
      authorTimestamp: iso(mergedAt - HOUR),
      fileCount: 2,
      url: `${REPO_URL}/commit/${hash}`,
      issueKeys: [key],
      updateSequenceId: seq,
    });

    if (dev.pr) {
      pullRequests.push({
        id: String(dev.pr.number),
        displayId: `#${dev.pr.number}`,
        issueKeys: [key],
        status: dev.pr.open ? 'OPEN' : 'MERGED',
        title: `${key} ${summary}`,
        author: AUTHOR,
        commentCount: 0,
        sourceBranch: dev.pr.branch,
        destinationBranch: 'main',
        lastUpdate: iso(mergedAt),
        reviewers: (dev.pr.reviewers ?? []).map((name) => ({
          name: `${name} (sample)`,
          email: `${name.toLowerCase().replace(/\s+/g, '.')}@kitepoint.example`,
          approvalStatus: 'APPROVED',
        })),
        url: `${REPO_URL}/pull/${dev.pr.number}`,
        updateSequenceId: seq,
      });
    }

    if (dev.build) {
      builds.push({
        schemaVersion: '1.0',
        pipelineId: 'kitepoint-billing-ci',
        buildNumber: n,
        updateSequenceNumber: seq,
        displayName: `CI #${n} · ${key}`,
        label: `CI #${n}`,
        description: 'Unit tests (sample data)',
        url: `${REPO_URL}/actions/runs/${n}`,
        state: 'successful',
        lastUpdated: iso(shippedAt - HOUR),
        issueKeys: [key],
        testInfo: { totalNumber: 42, numberPassed: 42, numberFailed: 0, numberSkipped: 0 },
      });
    }

    if (dev.deploy) {
      const envs = [
        ...(dev.deploy.staging ? [{ id: 'staging', displayName: 'Staging', type: 'staging', at: shippedAt - 30 * 60e3 }] : []),
        { id: 'production', displayName: 'Production', type: 'production', at: shippedAt },
      ];
      envs.forEach((env, e) => {
        deployments.push({
          schemaVersion: '1.0',
          deploymentSequenceNumber: n * 10 + e,
          updateSequenceNumber: seq,
          issueKeys: [key],
          displayName: `${key} to ${env.displayName}`,
          description: 'Deploy billing service (sample data)',
          url: `${REPO_URL}/deployments/${n * 10 + e}`,
          lastUpdated: iso(env.at),
          label: `v1.${n}.0`,
          state: 'successful',
          pipeline: { id: 'kitepoint-billing-deploy', displayName: 'Deploy billing service', url: `${REPO_URL}/actions` },
          environment: { id: env.id, displayName: env.displayName, type: env.type },
        });
      });
    }
  });

  return {
    devinfo: {
      repositories: [
        {
          id: 'kitepoint-billing',
          name: 'kitepoint-billing (sample)',
          url: REPO_URL,
          commits,
          pullRequests,
          branches: [],
          updateSequenceId: seq,
        },
      ],
      properties: { source: 'clean-close-demo' },
    },
    builds: { builds, properties: { source: 'clean-close-demo' } },
    deployments: { deployments, properties: { source: 'clean-close-demo' } },
  };
}

async function post(path, body) {
  const res = await api.asApp().requestJira(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(`Jira ${res.status} on ${path}: ${text.slice(0, 300)}`);
  return json;
}

/** Push the sample data. Returns a short summary for the seeder log. */
export async function pushDevData(items, close, nowIso) {
  const p = buildDevPayloads(items, close, nowIso);
  const [dev, builds, deploys] = await Promise.all([
    post(route`/rest/devinfo/0.10/bulk`, p.devinfo),
    post(route`/rest/builds/0.1/bulk`, p.builds),
    post(route`/rest/deployments/0.1/bulk`, p.deployments),
  ]);
  const problems = [
    ...(builds.rejectedBuilds ?? []).map((r) => `build ${JSON.stringify(r.errors)}`),
    ...(deploys.rejectedDeployments ?? []).map((r) => `deployment ${JSON.stringify(r.errors)}`),
    ...(dev.failedRepositories ? [`devinfo ${JSON.stringify(dev.failedRepositories)}`] : []),
    ...[...(builds.unknownIssueKeys ?? []), ...(deploys.unknownIssueKeys ?? []), ...(dev.unknownIssueKeys ?? [])].map((k) => `unknown issue ${k}`),
  ];
  if (problems.length) console.warn('Sample dev data problems', problems);
  return {
    pullRequests: p.devinfo.repositories[0].pullRequests.length,
    commits: p.devinfo.repositories[0].commits.length,
    builds: p.builds.builds.length,
    deployments: p.deployments.deployments.length,
    problems,
  };
}
