import { buildSystemsMap } from '../../src/engine/systems.js';

/** Kitepoint Analytics, the demo company, as a systems map. */
export const kitepointMap = () =>
  buildSystemsMap(
    [
      { serviceKey: 'billing', name: 'Billing service', financiallySignificant: true, aliases: ['kitepoint-billing', 'billing-service'] },
      { serviceKey: 'payments', name: 'Payments service', financiallySignificant: true, aliases: ['payments-service'] },
      { serviceKey: 'usage', name: 'Usage pipeline', financiallySignificant: true },
      { serviceKey: 'revsync', name: 'Revenue sync', financiallySignificant: true },
      { serviceKey: 'auth', name: 'Auth service', financiallySignificant: false },
    ],
    [
      { serviceKey: 'billing', closeArea: 'Revenue reconciliation' },
      { serviceKey: 'billing', closeArea: 'AR aging' },
      { serviceKey: 'billing', closeArea: 'Deferred revenue' },
      { serviceKey: 'payments', closeArea: 'Cash reconciliation' },
      { serviceKey: 'usage', closeArea: 'Usage revenue accrual' },
      { serviceKey: 'revsync', closeArea: 'Journal-entry completeness' },
      { serviceKey: 'auth', closeArea: 'Should be ignored' },
    ]
  );

export const CONTROLLER = 'acct-controller';
export const ctxAt = (now, extra = {}) => ({ map: kitepointMap(), now, policy: { controllerIds: [CONTROLLER] }, ...extra });
