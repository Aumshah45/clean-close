import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDevPayloads, timeline } from '../src/devdata.js';
import { DEMO } from '../src/demo.js';

const runningClose = { start: '2026-11-27', end: '2026-12-07', running: true };
const now = '2026-12-04T15:00:00.000Z';
const items = DEMO.engineering.map((e, i) => ({ ...e, key: `KPB-${i + 1}` }));

test('timeline: "during" is hours before now, never before the close starts', () => {
  const at = timeline(runningClose, now);
  assert.equal(new Date(at({ during: 6 })).toISOString(), '2026-12-04T09:00:00.000Z');
  assert.equal(new Date(at({ during: 1000 })).toISOString(), '2026-11-27T10:00:00.000Z');
  assert.equal(new Date(at({ before: 6 })).toISOString(), '2026-11-21T14:00:00.000Z');
});

test('timeline: a finished close anchors on its last day', () => {
  const at = timeline({ ...runningClose, running: false }, '2026-12-20T00:00:00.000Z');
  assert.equal(new Date(at({ during: 2 })).toISOString(), '2026-12-07T15:00:00.000Z');
});

test('payloads follow the demo story', () => {
  const p = buildDevPayloads(items, runningClose, now);
  const prs = p.devinfo.repositories[0].pullRequests;
  assert.deepEqual(prs.map((x) => x.issueKeys[0]), ['KPB-1', 'KPB-4', 'KPB-5', 'KPB-6']);
  assert.equal(prs.find((x) => x.issueKeys[0] === 'KPB-5').status, 'OPEN');
  assert.equal(prs.find((x) => x.issueKeys[0] === 'KPB-6').reviewers[0].approvalStatus, 'APPROVED');
  assert.equal(p.devinfo.repositories[0].commits.length, 5); // KPB-3 is fixed by KPB-4, no own commit
  const prod = p.deployments.deployments.filter((d) => d.environment.type === 'production').map((d) => d.issueKeys[0]);
  assert.deepEqual(prod, ['KPB-1', 'KPB-2', 'KPB-4', 'KPB-6']);
  // Builds pass before the production deploy, so test evidence holds.
  for (const d of p.deployments.deployments.filter((x) => x.environment.type === 'production')) {
    const b = p.builds.builds.find((x) => x.issueKeys[0] === d.issueKeys[0]);
    assert.ok(Date.parse(b.lastUpdated) < Date.parse(d.lastUpdated));
  }
  // The clean change shipped before the close; the others during it.
  const kpb6 = p.deployments.deployments.find((d) => d.issueKeys[0] === 'KPB-6' && d.environment.type === 'production');
  assert.ok(kpb6.lastUpdated < '2026-11-27');
});

test('deployment ids are unique per pipeline and environment', () => {
  const p = buildDevPayloads(items, runningClose, now);
  const ids = p.deployments.deployments.map((d) => `${d.pipeline.id}/${d.environment.id}/${d.deploymentSequenceNumber}`);
  assert.equal(new Set(ids).size, ids.length);
});
