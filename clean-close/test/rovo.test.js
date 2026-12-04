import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeBrief, signoffBrief } from '../src/rovo.js';

const cockpit = {
  seeded: true,
  close: { periodId: '2026-11', label: 'Nov 2026', start: '2026-11-27', end: '2026-12-07', running: true, wdLabel: 'WD4' },
  frozen: ['Billing service'],
  tasks: [
    { taskKey: 'FIN-1', title: 'Revenue reconciliation', state: 'possible_misstatement', reasons: [{ key: 'ITO-1', title: 'Export duplicating', rule: 'INCIDENT_ON_MAPPED_SERVICE', impact: '214 invoices, Nov 28–30, re-run planned' }, { key: 'BILL-3', title: 'Dupes on retry', rule: 'BUG_ON_FINANCIAL_DATA', impact: null }] },
    { taskKey: 'FIN-4', title: 'Cash reconciliation', state: 'ok', reasons: [] },
  ],
  findings: [],
  changes: [
    { ref: 'BILL-1', title: 'Discount', deployedAt: '2026-12-03T15:07:00Z', duringClose: '2026-11', exceptions: [{ rule: 'DEPLOYED_BEFORE_APPROVAL', severity: 'low', message: 'retro' }] },
    { ref: 'BILL-2', title: 'Proration', deployedAt: '2026-12-03T15:08:00Z', duringClose: '2026-11', exceptions: [{ rule: 'UNAPPROVED_CHANGE', severity: 'high', message: 'none' }, { rule: 'FREEZE_WITHOUT_SIGNOFF', severity: 'high', message: 'freeze' }] },
  ],
  counts: { atRisk: 1, exceptions: 2, openQuestions: 1 },
};

test('close brief: tasks at risk with causes and engineering answers', () => {
  const b = closeBrief(cockpit);
  assert.equal(b.close.window, 'Nov 27 – Dec 7');
  assert.equal(b.closeTasksAtRisk[0].status, 'Possible misstatement');
  assert.equal(b.closeTasksAtRisk[0].becauseOf[0].engineeringAnswer, '214 invoices, Nov 28–30, re-run planned');
  assert.equal(b.closeTasksAtRisk[0].becauseOf[1].engineeringAnswer, 'not answered yet');
  assert.deepEqual(b.closeTasksOnTrack, ['FIN-4 Cash reconciliation']);
});

test('close brief: changes split by whether they have serious exceptions', () => {
  const b = closeBrief(cockpit);
  assert.deepEqual(b.changesWithExceptions.map((c) => c.key), ['BILL-2']);
  assert.equal(b.changesWithoutSeriousExceptions[0].exceptions[0].check, 'Retrospective controller approval');
});

test('sign-off brief lists only freeze exceptions', () => {
  assert.deepEqual(signoffBrief(cockpit).awaitingControllerSignOff.map((c) => c.key), ['BILL-2']);
});

test('not configured', () => {
  assert.equal(closeBrief({ ...cockpit, seeded: false, tasks: [] }).status, 'not_configured');
});
