import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSnapshot, changeEvidence, hashSnapshot, packTitle, packToStorage, sodResult } from '../src/engine/pack.js';

const close = { periodId: '2026-11', label: 'Nov 2026', start: '2026-11-27', end: '2026-12-07' };

const tasks = [
  { taskKey: 'FIN-1', title: 'Revenue reconciliation', state: 'possible_misstatement', reasons: [{ key: 'ITO-1', title: 'Export <dupes>', rule: 'INCIDENT_ON_MAPPED_SERVICE', impact: '214 invoices' }] },
  { taskKey: 'FIN-4', title: 'Cash reconciliation', state: 'ok', reasons: [] },
];
const findings = [{ key: 'ITO-1', title: 'Export <dupes>', rule: 'INCIDENT_ON_MAPPED_SERVICE', state: 'possible_misstatement', closeAreas: ['Revenue'], impact: '214 invoices' }];

const signedOff = {
  ref: 'BILL-1',
  title: 'Annual discount',
  duringClose: '2026-11',
  deployedAt: '2026-12-03T15:00:00.000Z',
  exceptions: [{ rule: 'DEPLOYED_BEFORE_APPROVAL', severity: 'low', message: 'Approved retrospectively.' }],
  evaluated: { serviceKeys: ['billing'], deployedAt: '2026-12-03T15:00:00.000Z', independentApprovers: ['ctrl-1'], exceptions: [] },
  change: {
    approvals: [{ userId: 'ctrl-1', decision: 'approved', source: 'clean-close', role: 'controller', at: '2026-12-04T09:00:00.000Z' }],
    tests: [{ ref: 'CI #1', status: 'passed', at: '2026-12-03T14:00:00.000Z' }],
    deployments: [{ environment: 'production', at: '2026-12-03T15:00:00.000Z', url: 'https://example.com/d/10' }],
    pullRequests: [{ title: 'BILL-1 Annual discount', status: 'MERGED', url: 'https://example.com/pr/1', author: null }],
  },
};
const unapproved = {
  ref: 'BILL-2',
  title: 'Proration',
  duringClose: '2026-11',
  deployedAt: '2026-12-02T10:00:00.000Z',
  exceptions: [
    { rule: 'UNAPPROVED_CHANGE', severity: 'high', message: 'Deployed with no approval.' },
    { rule: 'NO_TEST_EVIDENCE', severity: 'medium', message: 'No tests.' },
  ],
  evaluated: { serviceKeys: ['billing'], deployedAt: '2026-12-02T10:00:00.000Z', independentApprovers: [] },
  change: { approvals: [], tests: [{ ref: 'CI #2', status: 'passed', at: '2026-12-02T11:00:00.000Z' }], deployments: [], pullRequests: [] },
};
const unshipped = { ref: 'BILL-5', title: 'Schema', deployedAt: null, exceptions: [], evaluated: { deployedAt: null }, change: {} };

const snap = () =>
  buildSnapshot({ close, tasks, findings, changes: [signedOff, unapproved, unshipped], auditHead: 'abc', generatedAt: '2026-12-05T10:00:00.000Z', generatedBy: 'me', serviceName: (k) => (k === 'billing' ? 'Billing service' : k) });

test('population is production changes only, oldest first', () => {
  assert.deepEqual(snap().changes.map((c) => c.key), ['BILL-2', 'BILL-1']);
});

test('totals', () => {
  assert.deepEqual(snap().totals, { closeTasks: 2, closeTasksAtRisk: 1, impactQuestionsUnanswered: 0, changes: 2, clean: 0, withExceptions: 1, retrospectiveApprovals: 1 });
});

test('change evidence: approvals, tests before production, segregation of duties', () => {
  const [bill2, bill1] = snap().changes;
  assert.equal(bill1.result, 'notes only');
  assert.equal(bill1.tests.passedBeforeProduction, true);
  assert.equal(bill1.approvals[0].via, 'Clean Close sign-off');
  assert.equal(bill1.approvals[0].independent, true);
  assert.equal(bill1.segregationOfDuties, 'pass');
  assert.deepEqual(bill1.services, ['Billing service']);
  assert.equal(bill2.result, 'exceptions');
  assert.equal(bill2.tests.passedBeforeProduction, false, 'a build after the deploy is not evidence');
  assert.equal(bill2.segregationOfDuties, 'no approval');
});

test('unlinked reviewers keep no account id', () => {
  const row = changeEvidence({ ref: 'X-1', exceptions: [], evaluated: { independentApprovers: ['unlinked:1:0'] }, change: { approvals: [{ userId: 'unlinked:1:0', decision: 'approved', verified: false, name: null }] } });
  assert.equal(row.approvals[0].accountId, null);
});

test('segregation of duties results', () => {
  assert.equal(sodResult({ exceptions: [{ rule: 'SELF_APPROVAL' }], independentApprovers: [] }), 'fail');
  assert.equal(sodResult({ exceptions: [{ rule: 'APPROVER_UNVERIFIED' }], independentApprovers: ['u'] }), 'not verifiable');
  assert.equal(sodResult({ exceptions: [], independentApprovers: ['u'] }), 'pass');
});

test('hash is stable across key order and changes with content', () => {
  const a = snap();
  const b = Object.fromEntries(Object.entries(a).reverse());
  assert.equal(hashSnapshot(a), hashSnapshot(b));
  assert.match(hashSnapshot(a), /^[0-9a-f]{64}$/);
  const tampered = { ...a, totals: { ...a.totals, clean: 2 } };
  assert.notEqual(hashSnapshot(a), hashSnapshot(tampered));
});

test('storage format: escaped, linked, with hash and mentions', () => {
  const s = snap();
  const html = packToStorage(s, 'f'.repeat(64), { siteUrl: 'https://acme.atlassian.net/' });
  assert.ok(html.includes('Export &lt;dupes&gt;'));
  assert.ok(!html.includes('<dupes>'));
  assert.ok(html.includes('<a href="https://acme.atlassian.net/browse/BILL-1">BILL-1</a>'));
  assert.ok(html.includes('<ri:user ri:account-id="ctrl-1" />'));
  assert.ok(html.includes('f'.repeat(64)));
  assert.ok(html.includes('Retrospective controller approval'));
  assert.equal(packTitle(s), 'Clean Close evidence pack · Nov 2026 close · 2026-12-05 10:00 UTC');
});
