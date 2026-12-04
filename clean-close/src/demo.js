/**
 * Kitepoint Analytics: the fictional SaaS company in the Clean Close demo.
 * Everything here is sample configuration, clearly labelled as demo data.
 */
export const DEMO = Object.freeze({
  financeProject: { key: 'FIN', name: 'Kitepoint Finance Close' },
  engineeringProjectKey: 'BILL',
  incidentProjectKey: 'ITO', // JSM project on Codegeist dev sites, if present

  systems: [
    { serviceKey: 'billing', name: 'Billing service', financiallySignificant: true, aliases: ['billing-service', 'kitepoint-billing', 'BILL'] },
    { serviceKey: 'payments', name: 'Payments service', financiallySignificant: true, aliases: ['payments-service'] },
    { serviceKey: 'usage', name: 'Usage pipeline', financiallySignificant: true, aliases: ['usage-pipeline'] },
    { serviceKey: 'revsync', name: 'Revenue sync', financiallySignificant: true, aliases: ['revenue-sync'] },
    { serviceKey: 'auth', name: 'Auth service', financiallySignificant: false, aliases: ['auth-service'] },
  ],
  dependencies: [
    { serviceKey: 'billing', closeArea: 'Revenue reconciliation' },
    { serviceKey: 'billing', closeArea: 'AR aging' },
    { serviceKey: 'billing', closeArea: 'Deferred revenue' },
    { serviceKey: 'payments', closeArea: 'Cash reconciliation' },
    { serviceKey: 'usage', closeArea: 'Usage revenue accrual' },
    { serviceKey: 'revsync', closeArea: 'Journal-entry completeness' },
  ],

  closeTasks: [
    { title: 'Revenue reconciliation', closeArea: 'Revenue reconciliation', description: 'Reconcile billed revenue in the billing system to the general ledger.' },
    { title: 'AR aging review', closeArea: 'AR aging', description: 'Review accounts-receivable aging and the bad-debt reserve.' },
    { title: 'Deferred revenue roll-forward', closeArea: 'Deferred revenue', description: 'Roll forward deferred revenue for annual and multi-year plans.' },
    { title: 'Cash reconciliation', closeArea: 'Cash reconciliation', description: 'Match payment-processor settlements to bank deposits.' },
    { title: 'Usage revenue accrual', closeArea: 'Usage revenue accrual', description: 'Accrue usage-based revenue not yet invoiced.' },
    { title: 'Journal-entry completeness check', closeArea: 'Journal-entry completeness', description: 'Confirm the revenue sync posted every journal entry for the period.' },
    { title: 'Flux analysis', closeArea: 'Flux analysis', description: 'Explain month-over-month movements in revenue and expense lines.' },
  ],

  /**
   * Engineering work in the billing team's project. `dev` describes the sample
   * pull requests, builds and deployments pushed when the site has no real dev
   * tools connected. Times are relative to the close Clean Close focuses on:
   * `during` = hours before "now" inside the close, `before` = days before it starts.
   */
  engineering: [
    {
      summary: 'Add annual-plan discount to invoice calculation',
      type: 'Task',
      description: 'Pricing change: annual plans get 15% off. Touches invoice line-item calculation.',
      dev: { pr: { number: 1, branch: 'BILL-1-annual-discount', reviewers: [] }, build: true, deploy: { during: 30, staging: true } },
    },
    {
      summary: 'Partial-month proration rounds down instead of half-up',
      type: 'Bug',
      description: 'Proration for mid-month upgrades rounds each line down; customers under-billed by up to $0.99 per invoice.',
      dev: { commitOnly: true, build: true, deploy: { during: 29 } },
    },
    {
      summary: 'Billing export duplicates line items on retry',
      type: 'Bug',
      description: 'When the export job retries after a timeout, line items already sent are sent again.',
    },
    {
      summary: 'Hotfix: idempotency key on billing export',
      type: 'Task',
      description: 'Add an idempotency key so retried export batches are de-duplicated downstream.',
      fixes: 'Billing export duplicates line items on retry',
      dev: { pr: { number: 2, branch: 'BILL-4-idempotency-key', reviewers: [] }, build: true, deploy: { during: 6 } },
    },
    {
      summary: 'Migrate usage events to new pipeline schema',
      type: 'Task',
      description: 'Usage pipeline v2 schema; affects usage-based revenue accrual.',
      dev: { pr: { number: 3, branch: 'BILL-5-usage-schema-v2', open: true, reviewers: [] }, build: true },
    },
    {
      summary: 'Round tax lines to the cent before totalling',
      type: 'Task',
      description: 'Tax lines are now rounded per line before the invoice total is computed. Reviewed and shipped before the close started.',
      dev: { pr: { number: 4, branch: 'BILL-6-tax-rounding', reviewers: ['Priya Raman'] }, build: true, deploy: { before: 6, staging: true } },
    },
  ],

  incident: {
    summary: 'Billing export duplicating line items',
    description: 'The nightly billing export is sending some invoice line items twice to the accounting system after retries. Started around 14:00 UTC.',
  },
});
