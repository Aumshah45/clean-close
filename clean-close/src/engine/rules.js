/**
 * Clean Close rules engine. Deterministic yes/no checks, no AI.
 *
 * Two families:
 * 1. Close risk: incidents and bugs on financially significant services put
 *    the close areas that depend on them at risk and trigger an impact question.
 * 2. Change controls (ITGC): every production change to a financially
 *    significant service is checked for approval, segregation of duties, test
 *    evidence, ordering, freeze sign-off and emergency follow-up.
 *
 * The engine never reads ledger amounts and never decides whether a control
 * is "effective"; it assembles the population and flags exceptions.
 */
import { activeClose, closeWindow, inWindow, periodOf } from './calendar.js';
import { closeAreasForAll, significantOnly } from './systems.js';

export const RULES = Object.freeze({
  INCIDENT_ON_MAPPED_SERVICE: 'INCIDENT_ON_MAPPED_SERVICE',
  BUG_ON_FINANCIAL_DATA: 'BUG_ON_FINANCIAL_DATA',
  UNAPPROVED_CHANGE: 'UNAPPROVED_CHANGE',
  SELF_APPROVAL: 'SELF_APPROVAL',
  DEPLOYER_IS_APPROVER: 'DEPLOYER_IS_APPROVER',
  NO_TEST_EVIDENCE: 'NO_TEST_EVIDENCE',
  DEPLOYED_BEFORE_APPROVAL: 'DEPLOYED_BEFORE_APPROVAL',
  FREEZE_WITHOUT_SIGNOFF: 'FREEZE_WITHOUT_SIGNOFF',
  APPROVER_UNVERIFIED: 'APPROVER_UNVERIFIED',
  EMERGENCY_RETRO_PENDING: 'EMERGENCY_RETRO_PENDING',
  EMERGENCY_RETRO_OVERDUE: 'EMERGENCY_RETRO_OVERDUE',
});

export const DEFAULT_POLICY = Object.freeze({
  forbidSelfApproval: true,
  forbidDeployerApproval: false, // stricter shops also forbid the deployer approving
  requireTests: true,
  emergencyRetroDays: 3,
  controllerIds: [], // account ids allowed to sign off changes during the close
});

/** Risk states for close tasks, mildest first. */
export const RISK_STATES = ['ok', 'watch', 'at_risk', 'possible_misstatement'];
const worse = (a, b) => (RISK_STATES.indexOf(b) > RISK_STATES.indexOf(a) ? b : a);

const ts = (iso) => Date.parse(iso);
const DAY_MS = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* 1. Close risk from incidents and bugs                               */
/* ------------------------------------------------------------------ */

/**
 * Evaluate an incident or bug.
 * @param {{key, type: 'incident'|'bug', serviceKeys: string[], status: 'open'|'resolved',
 *          createdAt: string, resolvedAt?: string, title?: string}} item
 * @param {{map, calendar?, now: string}} ctx
 * @returns {null | {rule, key, periodId, serviceKeys, closeAreas, state, window, askImpact: 'incident'|'bug'}}
 */
export function evaluateWorkItem(item, ctx) {
  const services = significantOnly(ctx.map, item.serviceKeys ?? []);
  if (!services.length) return null;
  const closeAreas = closeAreasForAll(ctx.map, services);

  // Which period's numbers can this affect? If it starts while a close is
  // running, it hits the period being closed (data is still being
  // reconciled); otherwise the period it started in.
  const periodId = item.periodId ?? activeClose(item.createdAt, ctx.calendar)?.periodId ?? periodOf(item.createdAt);
  const window = { from: item.createdAt, to: item.status === 'resolved' ? item.resolvedAt ?? null : null };

  if (item.type === 'incident') {
    return {
      rule: RULES.INCIDENT_ON_MAPPED_SERVICE,
      key: item.key,
      periodId,
      serviceKeys: services,
      closeAreas,
      state: item.status === 'open' ? 'at_risk' : 'watch',
      window,
      askImpact: 'incident',
    };
  }
  if (item.type === 'bug') {
    return {
      rule: RULES.BUG_ON_FINANCIAL_DATA,
      key: item.key,
      periodId,
      serviceKeys: services,
      closeAreas,
      state: 'possible_misstatement',
      window,
      askImpact: 'bug',
    };
  }
  return null;
}

/**
 * Roll findings up onto close tasks. Each task belongs to one close area; its
 * state is the worst state among findings touching that area in its period.
 * @param {Array<{key, closeArea, periodId}>} tasks
 * @param {Array<ReturnType<typeof evaluateWorkItem>>} findings
 */
export function closeTaskRisks(tasks, findings) {
  return tasks.map((task) => {
    const reasons = findings.filter((f) => f && f.periodId === task.periodId && f.closeAreas.includes(task.closeArea));
    const state = reasons.reduce((s, f) => worse(s, f.state), 'ok');
    return { taskKey: task.key, periodId: task.periodId, closeArea: task.closeArea, state, reasons: reasons.map((f) => ({ rule: f.rule, key: f.key, state: f.state, window: f.window })) };
  });
}

/* ------------------------------------------------------------------ */
/* 2. Change controls                                                  */
/* ------------------------------------------------------------------ */

/**
 * A change as Clean Close sees it, assembled from PRs, commits, JSM change
 * requests and deployments.
 * @typedef {object} Change
 * @property {string} ref                 e.g. 'github:kitepoint-billing#2' or 'ITO-9599'
 * @property {string[]} serviceKeys
 * @property {string} authorId
 * @property {boolean} [emergency]
 * @property {Array<{userId, decision: 'approved'|'declined'|'pending', at?: string}>} approvals
 * @property {Array<{ref, status: 'passed'|'failed', at: string}>} tests
 * @property {Array<{environment: string, at: string, by?: string}>} deployments
 */

/** First production deployment, or null if it hasn't reached production. */
export function firstProductionDeploy(change) {
  const prod = (change.deployments ?? []).filter((d) => d.environment === 'production').sort((a, b) => ts(a.at) - ts(b.at));
  return prod[0] ?? null;
}

/**
 * Evaluate one change.
 * @param {Change} change
 * @param {{map, calendar?, policy?, now: string}} ctx
 * @returns {{ref, inScope: boolean, periodId: string|null, deployedAt: string|null,
 *            independentApprovers: string[], duringClose: string|null,
 *            needsSignoff: boolean, exceptions: Array<{rule, severity, message}>}}
 */
export function evaluateChange(change, ctx) {
  const policy = { ...DEFAULT_POLICY, ...(ctx.policy ?? {}) };
  const services = significantOnly(ctx.map, change.serviceKeys ?? []);
  const deploy = firstProductionDeploy(change);
  const base = {
    ref: change.ref,
    inScope: services.length > 0,
    serviceKeys: services,
    periodId: deploy ? periodOf(deploy.at) : null,
    deployedAt: deploy?.at ?? null,
    deployedBy: deploy?.by ?? null,
    independentApprovers: [],
    duringClose: null,
    needsSignoff: false,
    exceptions: [],
  };
  if (!base.inScope) return base;

  const approved = (change.approvals ?? []).filter((a) => a.decision === 'approved');
  const deployer = deploy?.by;
  const isIndependent = (a) =>
    !(policy.forbidSelfApproval && a.userId === change.authorId) &&
    !(policy.forbidDeployerApproval && deployer && a.userId === deployer);
  const independent = approved.filter(isIndependent);
  base.independentApprovers = [...new Set(independent.map((a) => a.userId))];
  const ex = (rule, severity, message) => base.exceptions.push({ rule, severity, message });

  // Approval and segregation of duties.
  if (!independent.length) {
    if (change.emergency) {
      if (deploy) {
        const overdue = ts(ctx.now) - ts(deploy.at) > policy.emergencyRetroDays * DAY_MS;
        if (overdue) ex(RULES.EMERGENCY_RETRO_OVERDUE, 'high', `Emergency change has no retrospective approval ${policy.emergencyRetroDays} days after deployment.`);
        else ex(RULES.EMERGENCY_RETRO_PENDING, 'info', `Emergency change needs retrospective approval within ${policy.emergencyRetroDays} days of deployment.`);
      }
    } else if (approved.some((a) => a.userId === change.authorId)) {
      ex(RULES.SELF_APPROVAL, 'high', 'The only approval is from the change author (segregation of duties).');
    } else if (deploy) {
      ex(RULES.UNAPPROVED_CHANGE, 'high', 'Deployed to production with no approval on record.');
    } else {
      base.needsSignoff = true; // not deployed yet: still needs approval before it goes out
    }
  }
  if (independent.length && independent.every((a) => a.verified === false)) {
    ex(RULES.APPROVER_UNVERIFIED, 'low', "Approved in the pull request by a reviewer whose account isn't linked to Atlassian, so independence from the author can't be checked.");
  }
  if (policy.forbidDeployerApproval && deployer && approved.some((a) => a.userId === deployer)) {
    ex(RULES.DEPLOYER_IS_APPROVER, 'high', 'The person who deployed the change also approved it.');
  }

  // Ordering: approval must come before production.
  if (deploy && independent.length && !change.emergency) {
    const firstApproval = Math.min(...independent.filter((a) => a.at).map((a) => ts(a.at)));
    if (Number.isFinite(firstApproval) && ts(deploy.at) < firstApproval) {
      // A controller signing off after the fact is a recorded retrospective approval, not a hidden one.
      const retroByController = independent.every((a) => a.role === 'controller');
      if (retroByController) {
        ex(RULES.DEPLOYED_BEFORE_APPROVAL, 'low', 'Approved retrospectively: the controller signed off after it reached production.');
      } else {
        ex(RULES.DEPLOYED_BEFORE_APPROVAL, 'high', 'Deployed to production before it was approved.');
      }
    }
  }

  // Test evidence: a passing test run before production.
  if (policy.requireTests && deploy) {
    const passedBefore = (change.tests ?? []).some((t) => t.status === 'passed' && ts(t.at) <= ts(deploy.at));
    if (!passedBefore) ex(RULES.NO_TEST_EVIDENCE, 'medium', 'No passing test run recorded before the production deployment.');
  }

  // Close freeze: production changes during the close need a controller.
  const when = deploy?.at ?? ctx.now;
  const close = activeClose(when, ctx.calendar);
  if (close) {
    base.duringClose = close.periodId;
    const controllerOk = approved.some((a) => policy.controllerIds.includes(a.userId));
    if (!controllerOk) {
      if (deploy) ex(RULES.FREEZE_WITHOUT_SIGNOFF, 'high', `Deployed during the ${close.periodId} close (${close.start} to ${close.end}) without controller sign-off.`);
      else base.needsSignoff = true;
    }
  }
  return base;
}

/**
 * Freeze status for a service on a given day: what a coding agent or the
 * panel shows before someone ships.
 */
export function freezeStatus(serviceKey, day, ctx) {
  const significant = significantOnly(ctx.map, [serviceKey]).length > 0;
  const close = activeClose(day, ctx.calendar);
  if (!significant || !close) return { serviceKey, frozen: false, close: close ?? null };
  return {
    serviceKey,
    frozen: true,
    close,
    message: `${serviceKey} is in close freeze for ${close.periodId} until ${close.end}; production changes need controller approval.`,
  };
}

/** All in-scope changes deployed in a period (the ITGC population). */
export function changePopulation(changes, periodId, ctx) {
  return changes
    .map((c) => evaluateChange(c, ctx))
    .filter((r) => r.inScope && r.periodId === periodId)
    .sort((a, b) => ts(a.deployedAt) - ts(b.deployedAt));
}

export { closeWindow, inWindow };
