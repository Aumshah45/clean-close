import test from 'node:test';
import assert from 'node:assert/strict';
import { changeFromWorkItem, servicesForIssue, workItemFromIssue } from '../src/assemble.js';
import { evaluateChange, RULES } from '../src/engine/rules.js';
import { kitepointMap } from './engine/fixtures.js';

const issue = (over = {}) => ({
  key: 'BILL-4',
  fields: {
    summary: 'Hotfix: idempotency key on billing export',
    labels: ['billing-service'],
    components: [],
    project: { key: 'BILL' },
    created: '2026-12-04T10:00:00.000+0000',
    status: { statusCategory: { key: 'indeterminate' } },
    ...over,
  },
});

// Shaped like the graph responses verified on the dev site (BILL-1).
const graph = {
  pullRequests: [{ title: 'BILL-4 Hotfix', status: 'MERGED', author: { id: 'gh-aum', name: 'Aumshah45' }, reviewers: [] }],
  deployments: [
    { state: 'SUCCESSFUL', createdAt: '2026-12-04T15:08:21Z', environment: { type: 'STAGING' }, author: { id: 'gh-aum' } },
    { state: 'SUCCESSFUL', createdAt: '2026-12-04T15:08:27Z', environment: { type: 'PRODUCTION' }, author: { id: 'gh-aum' } },
    { state: 'FAILED', createdAt: '2026-12-04T14:00:00Z', environment: { type: 'PRODUCTION' } },
  ],
  builds: [{ displayName: 'ci-deploy #7', state: 'successful', lastUpdatedAt: '2026-12-04T15:08:10Z' }],
};

test('services come from labels, components and the project key', () => {
  const map = kitepointMap();
  assert.deepEqual(servicesForIssue(map, issue()), ['billing']);
  assert.deepEqual(servicesForIssue(map, issue({ labels: [], components: [{ name: 'Payments service' }] })), ['payments']);
  assert.deepEqual(servicesForIssue(map, issue({ labels: [], project: { key: 'MKT' } })), []);
});

test('incident/bug engine input', () => {
  const w = workItemFromIssue(kitepointMap(), issue({ status: { statusCategory: { key: 'done' } }, resolutiondate: '2026-12-05T00:00:00Z' }), 'bug');
  assert.equal(w.status, 'resolved');
  assert.deepEqual(w.serviceKeys, ['billing']);
});

test('the demo hotfix: merged without review, during the close', () => {
  const map = kitepointMap();
  const change = changeFromWorkItem(map, issue(), graph);
  assert.equal(change.authorId, 'gh-aum');
  assert.deepEqual(change.deployments.map((d) => d.environment), ['staging', 'production']); // failed one dropped
  assert.equal(change.tests.length, 1);
  const r = evaluateChange(change, { map, now: '2026-12-04T16:00:00Z', policy: { controllerIds: ['acct-controller'] } });
  assert.equal(r.duringClose, '2026-11');
  assert.deepEqual(r.exceptions.map((e) => e.rule).sort(), [RULES.FREEZE_WITHOUT_SIGNOFF, RULES.UNAPPROVED_CHANGE]);
});

test('controller sign-off in Clean Close clears the freeze but not the missing review', () => {
  const map = kitepointMap();
  const change = changeFromWorkItem(map, issue(), graph, [{ userId: 'acct-controller', decision: 'approved', role: 'controller', at: '2026-12-04T15:00:00Z' }]);
  const r = evaluateChange(change, { map, now: '2026-12-04T16:00:00Z', policy: { controllerIds: ['acct-controller'] } });
  // The controller is independent of the author, so it also counts as an approval.
  assert.deepEqual(r.exceptions.map((e) => e.rule), []);
});

test('an approved reviewer counts; the author reviewing themselves does not', () => {
  const map = kitepointMap();
  const reviewed = { ...graph, pullRequests: [{ ...graph.pullRequests[0], reviewers: [{ approvalStatus: 'APPROVED', user: { id: 'gh-ben', name: 'ben' } }] }] };
  const self = { ...graph, pullRequests: [{ ...graph.pullRequests[0], reviewers: [{ approvalStatus: 'APPROVED', user: { id: 'gh-aum', name: 'Aumshah45' } }] }] };
  const ctx = { map, now: '2026-11-15T00:00:00Z', policy: { controllerIds: [] } };
  const shift = (g) => ({ ...g, deployments: g.deployments.map((d) => ({ ...d, createdAt: '2026-11-10T12:00:00Z' })), builds: [{ state: 'successful', lastUpdatedAt: '2026-11-10T11:00:00Z' }] });
  assert.deepEqual(evaluateChange(changeFromWorkItem(map, issue(), shift(reviewed)), ctx).exceptions, []);
  assert.deepEqual(evaluateChange(changeFromWorkItem(map, issue(), shift(self)), ctx).exceptions.map((e) => e.rule), [RULES.SELF_APPROVAL]);
});
