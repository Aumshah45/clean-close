/** Plain-English names for engine outputs, shared by Rovo answers and evidence packs. */

export const STATE_LABEL = {
  possible_misstatement: 'Possible misstatement',
  at_risk: 'At risk',
  watch: 'Watch',
  ok: 'On track',
};

export const RULE_LABEL = {
  INCIDENT_ON_MAPPED_SERVICE: 'Incident on a financially significant system',
  BUG_ON_FINANCIAL_DATA: 'Bug that can corrupt financial data',
  UNAPPROVED_CHANGE: 'No approval on record',
  SELF_APPROVAL: 'Self-approved',
  DEPLOYER_IS_APPROVER: 'Deployer approved their own deployment',
  NO_TEST_EVIDENCE: 'No passing tests before production',
  DEPLOYED_BEFORE_APPROVAL: 'Deployed before approval',
  FREEZE_WITHOUT_SIGNOFF: 'Close freeze: no controller sign-off',
  EMERGENCY_RETRO_PENDING: 'Emergency change: retrospective approval due',
  EMERGENCY_RETRO_OVERDUE: 'Emergency change: retrospective approval overdue',
  APPROVER_UNVERIFIED: 'Approver not linked to Atlassian',
};

/** A controller's late sign-off reads as a retrospective approval, not a hidden one. */
export const exceptionLabel = (x) =>
  x.rule === 'DEPLOYED_BEFORE_APPROVAL' && x.severity === 'low' ? 'Retrospective controller approval' : RULE_LABEL[x.rule] ?? x.rule;
