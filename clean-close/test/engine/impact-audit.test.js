import test from 'node:test';
import assert from 'node:assert/strict';
import { questionsFor, summarizeAnswer, validateAnswer } from '../../src/engine/impact.js';
import { canonicalJson, chainEvent, verifyChain } from '../../src/engine/audit.js';

test('incident answer validates and summarises like the demo', () => {
  const r = validateAnswer('incident', { records: '214', recordType: 'invoices', from: '2026-11-28', to: '2026-11-30', correction: 're-run planned' });
  assert.equal(r.ok, true);
  assert.equal(summarizeAnswer(r.value), '214 invoices, Nov 28–30, re-run planned');
});

test('summaries cover ongoing, single-day and cross-month ranges', () => {
  const base = { records: 3, recordType: 'accounts', correction: 'not yet known' };
  assert.equal(summarizeAnswer({ ...base, from: '2026-11-28' }), '3 accounts, since Nov 28 (ongoing), not yet known');
  assert.equal(summarizeAnswer({ ...base, from: '2026-11-28', to: '2026-11-28' }), '3 accounts, Nov 28, not yet known');
  assert.equal(summarizeAnswer({ ...base, from: '2026-11-28', to: '2026-12-02' }), '3 accounts, Nov 28 – Dec 2, not yet known');
  assert.equal(summarizeAnswer({ ...base, records: 1200, from: '2026-11-03', to: '2026-11-20', direction: 'understated' }), '1,200 accounts, Nov 3–20, understated, not yet known');
});

test('invalid answers report per-field errors', () => {
  const r = validateAnswer('bug', { records: '-1', recordType: 'widgets', from: '2026-13-01', to: '2026-01-01', correction: 'maybe' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ['correction', 'direction', 'from', 'recordType', 'records']);
  const range = validateAnswer('incident', { records: 1, recordType: 'invoices', from: '2026-11-30', to: '2026-11-28', correction: 're-run planned' });
  assert.deepEqual(range.errors, { to: 'Must be on or after the start date' });
  assert.throws(() => questionsFor('deployment'));
});

test('canonical JSON ignores key order and undefined', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } }), '{"a":{"d":[1,{"x":1,"y":2}]},"b":1}');
});

test('audit chain verifies and detects tampering, deletion and reordering', () => {
  const raw = [
    { occurredAt: '2026-12-01T09:00:00Z', kind: 'rule_fired', subjectRef: 'ITO-1', payload: { rule: 'INCIDENT_ON_MAPPED_SERVICE' } },
    { occurredAt: '2026-12-01T09:05:00Z', kind: 'impact_question_sent', subjectRef: 'ITO-1', payload: {} },
    { occurredAt: '2026-12-02T10:00:00Z', kind: 'impact_answered', subjectRef: 'ITO-1', payload: { records: 214 } },
  ];
  const chain = [];
  for (const e of raw) chain.push(chainEvent(chain.at(-1)?.hash ?? null, e));
  const ok = verifyChain(chain);
  assert.equal(ok.ok, true);
  assert.equal(ok.head, chain[2].hash);

  const tampered = chain.map((e, i) => (i === 2 ? { ...e, payload: { records: 21 } } : e));
  assert.deepEqual(verifyChain(tampered), { ok: false, brokenAt: 2, reason: 'content does not match hash' });
  assert.equal(verifyChain([chain[0], chain[2]]).brokenAt, 1);
  assert.equal(verifyChain([chain[1], chain[0], chain[2]]).brokenAt, 0);
  assert.deepEqual(verifyChain([]), { ok: true, head: null });
});
