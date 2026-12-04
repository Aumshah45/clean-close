/**
 * Rovo actions. The GET actions return what Clean Close's deterministic
 * engine has already recorded, shaped for the agent to explain. The agent
 * writes the prose; these functions decide the facts. The one CREATE action
 * freezes the close's evidence into a hashed pack and publishes it.
 */
import * as repo from './db/repo.js';
import * as svc from './service.js';
import { STATE_LABEL, RULE_LABEL, exceptionLabel } from './engine/labels.js';

const STATE = STATE_LABEL;
const RULE = RULE_LABEL;

const day = (iso) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : null);

const GROUND_RULES = [
  'Clean Close never reads ledger amounts and does not certify controls; it shows what engineering did to the systems behind the numbers.',
  'Statuses come from fixed rules, not AI judgement. Quote them as given.',
];

const NOT_SET_UP = {
  status: 'not_configured',
  message: 'Clean Close has no close data yet. A Jira admin can load the demo or map financial systems in Jira settings > Apps > Clean Close setup.',
};

const changeView = (c) => ({
  key: c.ref,
  title: c.title,
  deployedToProduction: c.deployedAt ?? 'not yet',
  shippedDuringClose: Boolean(c.duringClose),
  exceptions: c.exceptions.map((x) => ({ severity: x.severity, check: exceptionLabel(x), detail: x.message })),
});

/** Close status for the cockpit's period: what's at risk, why, and change-control exceptions. */
export function closeBrief(cockpit) {
  if (!cockpit.seeded && !cockpit.tasks.length) return NOT_SET_UP;
  const { close } = cockpit;
  const atRisk = cockpit.tasks.filter((t) => t.state !== 'ok');
  const serious = (c) => c.exceptions.some((x) => x.severity !== 'low');
  return {
    close: {
      period: `${close.label} close`,
      window: `${day(close.start)} – ${day(close.end)}`,
      runningNow: close.running,
      workingDay: close.wdLabel,
      servicesInChangeFreeze: cockpit.frozen,
    },
    counts: {
      closeTasks: cockpit.tasks.length,
      closeTasksAtRisk: cockpit.counts.atRisk,
      impactQuestionsUnanswered: cockpit.counts.openQuestions,
      changeControlExceptions: cockpit.counts.exceptions,
    },
    closeTasksAtRisk: atRisk.map((t) => ({
      key: t.taskKey,
      title: t.title,
      status: STATE[t.state] ?? t.state,
      becauseOf: t.reasons.map((r) => ({
        key: r.key,
        title: r.title,
        why: RULE[r.rule] ?? r.rule,
        engineeringAnswer: r.impact ?? 'not answered yet',
      })),
    })),
    closeTasksOnTrack: cockpit.tasks.filter((t) => t.state === 'ok').map((t) => `${t.taskKey} ${t.title}`),
    changesWithExceptions: cockpit.changes.filter(serious).map(changeView),
    changesWithoutSeriousExceptions: cockpit.changes.filter((c) => !serious(c)).map(changeView),
    groundRules: GROUND_RULES,
  };
}

/** Production changes during the close that still need the controller. */
export function signoffBrief(cockpit) {
  if (!cockpit.seeded && !cockpit.tasks.length) return NOT_SET_UP;
  const pending = cockpit.changes.filter((c) => c.exceptions.some((x) => x.rule === 'FREEZE_WITHOUT_SIGNOFF'));
  return {
    period: `${cockpit.close.label} close`,
    awaitingControllerSignOff: pending.map(changeView),
    howToSignOff: 'A controller opens the work item, scrolls to the Clean Close panel and clicks "Sign off this change". The sign-off is recorded in the audit trail.',
    groundRules: GROUND_RULES,
  };
}

/** What Clean Close has recorded about one work item. */
export async function itemBrief(issueKey, ctx) {
  const key = String(issueKey ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key)) return { status: 'invalid', message: `"${issueKey}" isn't a Jira work item key (like BILL-1).` };

  const task = await repo.getCloseTask(key);
  if (task) {
    const brief = closeBrief(await svc.cockpit(ctx));
    const risk = brief.closeTasksAtRisk?.find((t) => t.key === key);
    return {
      key,
      kind: 'finance close task',
      closeArea: task.closeArea,
      status: risk ? risk.status : 'On track',
      becauseOf: risk?.becauseOf ?? [],
      groundRules: GROUND_RULES,
    };
  }

  const [finding, change, impact] = await Promise.all([repo.getFinding(key), repo.getChange(key), repo.getImpact(key)]);
  if (!finding && !change) {
    return {
      key,
      kind: 'no close impact recorded',
      message:
        'Clean Close has nothing recorded for this work item. It evaluates incidents and bugs on financially significant systems, and production changes in the engineering projects ' +
        `(${ctx.settings.engineeringProjectKeys.join(', ') || 'none configured'}).`,
    };
  }
  return {
    key,
    kind: change ? 'engineering change' : 'incident or bug',
    finding: finding
      ? {
          why: RULE[finding.rule] ?? finding.rule,
          status: STATE[finding.state] ?? finding.state,
          closeAreasAffected: finding.closeAreas,
          engineeringAnswer: impact?.summary ?? 'not answered yet',
        }
      : null,
    change: change ? changeView(change) : null,
    groundRules: GROUND_RULES,
  };
}

/* ---------- action handlers (manifest `action` modules) ---------- */

export async function closeStatus() {
  const ctx = await svc.loadContext();
  return closeBrief(await svc.cockpit(ctx));
}

export async function pendingSignoffs() {
  const ctx = await svc.loadContext();
  return signoffBrief(await svc.cockpit(ctx));
}

export async function checkItem(payload) {
  const ctx = await svc.loadContext();
  const key = payload?.issueKey || payload?.context?.jira?.issueKey;
  if (!key) return { status: 'missing_key', message: 'Which work item? Give a key like BILL-1, or ask from inside a work item.' };
  return itemBrief(key, ctx);
}

export async function buildEvidencePack(payload) {
  const ctx = await svc.loadContext();
  if (!ctx.settings.seededAt && !ctx.map.byKey.size) return NOT_SET_UP;
  const pack = await svc.generateEvidencePack(ctx, { accountId: payload?.context?.accountId ?? null });
  return {
    status: 'created',
    period: pack.period,
    confluencePage: pack.pageUrl ?? 'not published (no Confluence space chosen yet: generate the first pack from the close cockpit to pick one)',
    snapshotSha256: pack.hash,
    totals: pack.totals,
    note: 'The pack is a frozen snapshot. Its hash can be re-verified from the close cockpit.',
  };
}
