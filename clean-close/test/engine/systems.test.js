import test from 'node:test';
import assert from 'node:assert/strict';
import { closeAreasFor, closeAreasForAll, isFinanciallySignificant, resolveServices } from '../../src/engine/systems.js';
import { kitepointMap } from './fixtures.js';

test('significance and close areas', () => {
  const map = kitepointMap();
  assert.equal(isFinanciallySignificant(map, 'billing'), true);
  assert.equal(isFinanciallySignificant(map, 'auth'), false);
  assert.equal(isFinanciallySignificant(map, 'nope'), false);
  assert.deepEqual(closeAreasFor(map, 'billing'), ['Revenue reconciliation', 'AR aging', 'Deferred revenue']);
  assert.deepEqual(closeAreasFor(map, 'auth'), []); // not significant, so no areas
});

test('resolves services from labels, repos and JSM names, case-insensitively', () => {
  const map = kitepointMap();
  assert.deepEqual(resolveServices(map, { labels: ['billing-service', 'frontend'] }), ['billing']);
  assert.deepEqual(resolveServices(map, { repositories: ['Kitepoint-Billing'] }), ['billing']);
  assert.deepEqual(resolveServices(map, { affectedServices: ['Payments service', 'Auth service'] }), ['payments', 'auth']);
  assert.deepEqual(resolveServices(map, { labels: ['billing'], components: ['Billing service'] }), ['billing']);
  assert.deepEqual(resolveServices(map, {}), []);
});

test('union of close areas without duplicates', () => {
  const map = kitepointMap();
  assert.deepEqual(closeAreasForAll(map, ['payments', 'auth', 'payments']), ['Cash reconciliation']);
});
