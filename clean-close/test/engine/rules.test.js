import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, changePopulation, closeTaskRisks, evaluateChange, evaluateWorkItem, freezeStatus } from '../../src/engine/rules.js';
import { CONTROLLER, ctxAt } from './fixtures.js';

const rulesOf = (r) => r.exceptions.map((e) => e.rule).sort();

// A clean, approved, tested change deployed mid-month (outside any close).
const good = (over = {}) => ({
  ref: 'github:kitepoint-billing#10',
  serviceKeys: ['billing'],
  authorId: 'dev-ana',
  approvals: [{ userId: 'dev-ben', decision: 'approved', at: '2026-11-10T10:00:00Z' }],
  tests: [{ ref: 'run-1', status: 'passed', at: '2026-11-10T11:00:00Z' }],
  deployments: [
    { environment: 'staging', at: '2026-11-10T11:30:00Z', by: 'ci' },
    { environment: 'production', at: '2026-11-10T12:00:00Z', by: 'ci' },
  ],
  ...over,
});

/* ---------- close risk ---------- */

test('rule 1: open incident on a mapped service puts dependent areas at risk', () => {
  const f = evaluateWorkItem(
    { key: 'ITO-1', type: 'incident', serviceKeys: ['billing'], status: 'open', createdAt: '2026-11-28T14:00:00Z' },
    ctxAt('2026-12-01T09:00:00Z')
  );
  assert.equal(f.rule, RULES.INCIDENT_ON_MAPPED_SERVICE);
  assert.equal(f.state, 'at_risk');
  assert.equal(f.periodId, '2026-11');
  assert.deepEqual(f.closeAreas, ['Revenue reconciliation', 'AR aging', 'Deferred revenue']);
  assert.equal(f.askImpact, 'incident');
  assert.deepEqual(f.window, { from: '2026-11-28T14:00:00Z', to: null });
});

test('rule 1: an incident raised during the close counts against the period being closed', () => {
  const ctx = ctxAt('2026-12-04T12:00:00Z');
  const during = evaluateWorkItem({ key: 'ITO-9', type: 'incident', serviceKeys: ['billing'], status: 'open', createdAt: '2026-12-04T09:00:00Z' }, ctx);
  assert.equal(during.periodId, '2026-11'); // WD4 of the November close
  const after = evaluateWorkItem({ key: 'ITO-9', type: 'incident', serviceKeys: ['billing'], status: 'open', createdAt: '2026-12-15T09:00:00Z' }, ctx);
  assert.equal(after.periodId, '2026-12');
  const pinned = evaluateWorkItem({ key: 'ITO-9', type: 'incident', serviceKeys: ['billing'], status: 'open', createdAt: '2026-12-15T09:00:00Z', periodId: '2026-11' }, ctx);
  assert.equal(pinned.periodId, '2026-11');
});

test('rule 1: resolved incident drops to watch', () => {
  const f = evaluateWorkItem(
    { key: 'ITO-1', type: 'incident', serviceKeys: ['billing'], status: 'resolved', createdAt: '2026-11-28T14:00:00Z', resolvedAt: '2026-11-30T09:00:00Z' },
    ctxAt('2026-12-01T09:00:00Z')
  );
  assert.equal(f.state, 'watch');
  assert.equal(f.window.to, '2026-11-30T09:00:00Z');
});

test('rule 1: incidents on unmapped or non-significant services are ignored', () => {
  const ctx = ctxAt('2026-12-01T09:00:00Z');
  assert.equal(evaluateWorkItem({ key: 'X', type: 'incident', serviceKeys: ['auth'], status: 'open', createdAt: '2026-11-28T00:00:00Z' }, ctx), null);
  assert.equal(evaluateWorkItem({ key: 'X', type: 'incident', serviceKeys: [], status: 'open', createdAt: '2026-11-28T00:00:00Z' }, ctx), null);
});

test('rule 2: bug on financial data flags a possible misstatement', () => {
  const f = evaluateWorkItem(
    { key: 'BILL-2', type: 'bug', serviceKeys: ['billing'], status: 'resolved', createdAt: '2026-11-03T00:00:00Z', resolvedAt: '2026-11-20T00:00:00Z' },
    ctxAt('2026-12-01T09:00:00Z')
  );
  assert.equal(f.rule, RULES.BUG_ON_FINANCIAL_DATA);
  assert.equal(f.state, 'possible_misstatement');
  assert.equal(f.askImpact, 'bug');
});

test('close tasks take the worst state among findings for their area and period', () => {
  const ctx = ctxAt('2026-12-01T09:00:00Z');
  const findings = [
    evaluateWorkItem({ key: 'ITO-1', type: 'incident', serviceKeys: ['billing'], status: 'resolved', createdAt: '2026-11-28T00:00:00Z', resolvedAt: '2026-11-29T00:00:00Z' }, ctx),
    evaluateWorkItem({ key: 'ITO-2', type: 'incident', serviceKeys: ['billing'], status: 'open', createdAt: '2026-11-29T00:00:00Z' }, ctx),
    evaluateWorkItem({ key: 'ITO-3', type: 'incident', serviceKeys: ['payments'], status: 'open', createdAt: '2026-10-29T00:00:00Z' }, ctx), // October
  ];
  const risks = closeTaskRisks(
    [
      { key: 'FIN-1', closeArea: 'Revenue reconciliation', periodId: '2026-11' },
      { key: 'FIN-2', closeArea: 'Cash reconciliation', periodId: '2026-11' },
    ],
    findings
  );
  assert.equal(risks[0].state, 'at_risk');
  assert.deepEqual(risks[0].reasons.map((r) => r.key), ['ITO-1', 'ITO-2']);
  assert.equal(risks[1].state, 'ok'); // the payments incident is in October
});

/* ---------- change controls ---------- */

test('a clean change outside the close has no exceptions', () => {
  const r = evaluateChange(good(), ctxAt('2026-11-15T00:00:00Z'));
  assert.equal(r.inScope, true);
  assert.equal(r.periodId, '2026-11');
  assert.deepEqual(r.independentApprovers, ['dev-ben']);
  assert.deepEqual(r.exceptions, []);
  assert.equal(r.duringClose, null);
});

test('changes to non-significant services are out of scope', () => {
  const r = evaluateChange(good({ serviceKeys: ['auth'], approvals: [] }), ctxAt('2026-11-15T00:00:00Z'));
  assert.equal(r.inScope, false);
  assert.deepEqual(r.exceptions, []);
});

test('rule 3: deployed with no approval', () => {
  const r = evaluateChange(good({ approvals: [] }), ctxAt('2026-11-15T00:00:00Z'));
  assert.deepEqual(rulesOf(r), [RULES.UNAPPROVED_CHANGE]);
});

test('rule 3: declined or pending approvals do not count', () => {
  const r = evaluateChange(good({ approvals: [{ userId: 'dev-ben', decision: 'pending' }, { userId: 'dev-cy', decision: 'declined' }] }), ctxAt('2026-11-15T00:00:00Z'));
  assert.deepEqual(rulesOf(r), [RULES.UNAPPROVED_CHANGE]);
});

test('rule 3: not yet deployed and unapproved means it still needs sign-off, no exception', () => {
  const r = evaluateChange(good({ approvals: [], deployments: [] }), ctxAt('2026-11-15T00:00:00Z'));
  assert.deepEqual(r.exceptions, []);
  assert.equal(r.needsSignoff, true);
});

test('rule 4: author approving their own change is a segregation-of-duties exception', () => {
  const r = evaluateChange(good({ approvals: [{ userId: 'dev-ana', decision: 'approved', at: '2026-11-10T10:00:00Z' }] }), ctxAt('2026-11-15T00:00:00Z'));
  assert.deepEqual(rulesOf(r), [RULES.SELF_APPROVAL]);
});

test('rule 4: an independent approval alongside a self-approval is fine', () => {
  const r = evaluateChange(
    good({ approvals: [{ userId: 'dev-ana', decision: 'approved', at: '2026-11-10T09:00:00Z' }, { userId: 'dev-ben', decision: 'approved', at: '2026-11-10T10:00:00Z' }] }),
    ctxAt('2026-11-15T00:00:00Z')
  );
  assert.deepEqual(r.exceptions, []);
});

test('rule 4b: deployer approving is flagged only when policy forbids it', () => {
  const change = good({ deployments: [{ environment: 'production', at: '2026-11-10T12:00:00Z', by: 'dev-ben' }] });
  assert.deepEqual(evaluateChange(change, ctxAt('2026-11-15T00:00:00Z')).exceptions, []);
  const strict = ctxAt('2026-11-15T00:00:00Z', { policy: { forbidDeployerApproval: true, controllerIds: [CONTROLLER] } });
  assert.deepEqual(rulesOf(evaluateChange(change, strict)), [RULES.DEPLOYER_IS_APPROVER, RULES.UNAPPROVED_CHANGE]);
});

test('rule 5: no passing test before production', () => {
  assert.deepEqual(rulesOf(evaluateChange(good({ tests: [] }), ctxAt('2026-11-15T00:00:00Z'))), [RULES.NO_TEST_EVIDENCE]);
  const failed = good({ tests: [{ ref: 'r', status: 'failed', at: '2026-11-10T11:00:00Z' }] });
  assert.deepEqual(rulesOf(evaluateChange(failed, ctxAt('2026-11-15T00:00:00Z'))), [RULES.NO_TEST_EVIDENCE]);
  const late = good({ tests: [{ ref: 'r', status: 'passed', at: '2026-11-10T13:00:00Z' }] }); // after deploy
  assert.deepEqual(rulesOf(evaluateChange(late, ctxAt('2026-11-15T00:00:00Z'))), [RULES.NO_TEST_EVIDENCE]);
});

test('rule 5: test requirement can be turned off by policy', () => {
  const ctx = ctxAt('2026-11-15T00:00:00Z', { policy: { requireTests: false, controllerIds: [] } });
  assert.deepEqual(evaluateChange(good({ tests: [] }), ctx).exceptions, []);
});

test('rule 6: deployed before approval', () => {
  const r = evaluateChange(good({ approvals: [{ userId: 'dev-ben', decision: 'approved', at: '2026-11-10T15:00:00Z' }] }), ctxAt('2026-11-15T00:00:00Z'));
  assert.deepEqual(rulesOf(r), [RULES.DEPLOYED_BEFORE_APPROVAL]);
});

test('rule 6: controller sign-off after deployment is a low-severity retrospective approval', () => {
  const r = evaluateChange(
    good({ approvals: [{ userId: 'controller-cara', role: 'controller', decision: 'approved', at: '2026-11-10T15:00:00Z' }] }),
    ctxAt('2026-11-15T00:00:00Z')
  );
  assert.deepEqual(rulesOf(r), [RULES.DEPLOYED_BEFORE_APPROVAL]);
  assert.equal(r.exceptions[0].severity, 'low');
});

test('approval from a reviewer not linked to Atlassian counts, with a low-severity note', () => {
  const r = evaluateChange(
    good({ approvals: [{ userId: 'unlinked:4:0', decision: 'approved', verified: false }] }),
    ctxAt('2026-11-15T00:00:00Z')
  );
  assert.deepEqual(rulesOf(r), [RULES.APPROVER_UNVERIFIED]);
  assert.equal(r.exceptions[0].severity, 'low');
});

test('rule 7: production change during the close without controller sign-off', () => {
  // Deployed Fri 4 Dec 2026 = WD4 of the November close.
  const change = good({
    approvals: [{ userId: 'dev-ben', decision: 'approved', at: '2026-12-04T09:00:00Z' }],
    tests: [{ ref: 'r', status: 'passed', at: '2026-12-04T09:30:00Z' }],
    deployments: [{ environment: 'production', at: '2026-12-04T10:00:00Z', by: 'ci' }],
  });
  const r = evaluateChange(change, ctxAt('2026-12-04T12:00:00Z'));
  assert.equal(r.duringClose, '2026-11');
  assert.equal(r.periodId, '2026-12'); // it lands in December's change population
  assert.deepEqual(rulesOf(r), [RULES.FREEZE_WITHOUT_SIGNOFF]);
});

test('rule 7: controller sign-off clears the freeze', () => {
  const change = good({
    approvals: [
      { userId: 'dev-ben', decision: 'approved', at: '2026-12-04T09:00:00Z' },
      { userId: CONTROLLER, decision: 'approved', at: '2026-12-04T09:10:00Z' },
    ],
    tests: [{ ref: 'r', status: 'passed', at: '2026-12-04T09:30:00Z' }],
    deployments: [{ environment: 'production', at: '2026-12-04T10:00:00Z', by: 'ci' }],
  });
  assert.deepEqual(evaluateChange(change, ctxAt('2026-12-04T12:00:00Z')).exceptions, []);
});

test('rule 7: a planned change during the close needs sign-off before it ships', () => {
  const r = evaluateChange(good({ deployments: [] }), ctxAt('2026-12-02T12:00:00Z'));
  assert.equal(r.needsSignoff, true);
  assert.deepEqual(r.exceptions, []);
});

test('staging-only deployments are not production changes', () => {
  const r = evaluateChange(good({ approvals: [], deployments: [{ environment: 'staging', at: '2026-11-10T12:00:00Z' }] }), ctxAt('2026-11-15T00:00:00Z'));
  assert.equal(r.deployedAt, null);
  assert.deepEqual(r.exceptions, []);
  assert.equal(r.needsSignoff, true);
});

test('rule 8: emergency change awaits retrospective approval, then goes overdue', () => {
  const change = good({ emergency: true, approvals: [] });
  const pending = evaluateChange(change, ctxAt('2026-11-11T12:00:00Z'));
  assert.deepEqual(rulesOf(pending), [RULES.EMERGENCY_RETRO_PENDING]);
  const overdue = evaluateChange(change, ctxAt('2026-11-14T12:00:01Z'));
  assert.deepEqual(rulesOf(overdue), [RULES.EMERGENCY_RETRO_OVERDUE]);
  const done = evaluateChange(good({ emergency: true, approvals: [{ userId: 'dev-ben', decision: 'approved', at: '2026-11-12T00:00:00Z' }] }), ctxAt('2026-11-20T00:00:00Z'));
  assert.deepEqual(done.exceptions, []); // retrospective approval after deploy is allowed for emergencies
});

test('freeze status for coding agents', () => {
  const ctx = ctxAt('2026-12-04T12:00:00Z');
  const s = freezeStatus('payments', '2026-12-04', ctx);
  assert.equal(s.frozen, true);
  assert.match(s.message, /payments is in close freeze for 2026-11 until 2026-12-07/);
  assert.equal(freezeStatus('auth', '2026-12-04', ctx).frozen, false);
  assert.equal(freezeStatus('payments', '2026-12-15', ctx).frozen, false);
});

test('change population: in-scope production changes in the period, oldest first', () => {
  const ctx = ctxAt('2026-12-04T00:00:00Z');
  const pop = changePopulation(
    [
      good({ ref: 'b', deployments: [{ environment: 'production', at: '2026-11-20T00:00:00Z' }], tests: [{ ref: 't', status: 'passed', at: '2026-11-19T00:00:00Z' }] }),
      good({ ref: 'a' }),
      good({ ref: 'auth-change', serviceKeys: ['auth'] }),
      good({ ref: 'oct', deployments: [{ environment: 'production', at: '2026-10-20T00:00:00Z' }] }),
      good({ ref: 'unshipped', deployments: [] }),
    ],
    '2026-11',
    ctx
  );
  assert.deepEqual(pop.map((p) => p.ref), ['a', 'b']);
});
