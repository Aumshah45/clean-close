/**
 * Application services: the operations behind resolvers, triggers and the
 * seeder. They glue Jira, the Teamwork Graph, Forge SQL and the engine.
 */
import * as repo from './db/repo.js';
import { ensureSchema } from './db/index.js';
import { engineeringForWorkItem } from './graph.js';
import { unlessAuth, isAuthError, addComment, classify, createIssue, createProject, editIssue, getIssue, getProject, getSiteUrl, issueTypesFor, searchIssues, adf } from './jira.js';
import { changeFromWorkItem, servicesForIssue, workItemFromIssue } from './assemble.js';
import { activeClose, closeWindow, periodOf, previousPeriod, workingDayLabel } from './engine/calendar.js';
import { closeTaskRisks, evaluateChange, evaluateWorkItem, freezeStatus } from './engine/rules.js';
import { questionsFor, summarizeAnswer, validateAnswer } from './engine/impact.js';
import { getSystem } from './engine/systems.js';
import { DEMO } from './demo.js';
import { pushDevData } from './devdata.js';
import { buildSnapshot, hashSnapshot, packTitle, packToStorage } from './engine/pack.js';
import { createPage, listSpaces } from './confluence.js';

/** Everything the engine needs, loaded once per invocation. */
export async function loadContext(now = new Date().toISOString()) {
  await ensureSchema();
  const [settings, map] = await Promise.all([repo.getSettings(), repo.loadSystemsMap()]);
  return { settings, map, calendar: settings.calendar, policy: settings.policy, now };
}

/** The close Clean Close is focused on: the one running now, else the last one. */
export function focusClose(ctx) {
  const running = activeClose(ctx.now, ctx.calendar);
  if (running) return { ...running, running: true, wdLabel: workingDayLabel(ctx.now, running, ctx.calendar.holidays) };
  const last = closeWindow(previousPeriod(periodOf(ctx.now)), ctx.calendar);
  return { ...last, running: false, wdLabel: null };
}

const monthName = (periodId) =>
  new Date(`${periodId}-01T00:00:00Z`).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/* ------------------------------------------------------------------ */
/* Incidents and bugs                                                  */
/* ------------------------------------------------------------------ */

/**
 * Evaluate an incident or bug and store (or clear) its finding. On a new
 * finding, record the impact question and, if asked, comment on the issue.
 */
export async function processWorkItem(issue, ctx, { comment = true, as = 'app' } = {}) {
  const type = classify(issue);
  if (type !== 'incident' && type !== 'bug') return null;
  const finding = evaluateWorkItem(workItemFromIssue(ctx.map, issue, type), ctx);
  const existing = await repo.getFinding(issue.key);
  if (!finding) {
    if (existing) await repo.deleteFinding(issue.key);
    return null;
  }
  await repo.upsertFinding(finding, issue.fields?.summary);
  if (!existing || existing.state !== finding.state) {
    await repo.appendEvent('finding', issue.key, { rule: finding.rule, state: finding.state, periodId: finding.periodId, closeAreas: finding.closeAreas });
  }
  if (!existing) {
    await repo.ensureImpactQuestion(issue.key, finding.periodId, finding.askImpact);
    await repo.appendEvent('impact_question_sent', issue.key, { kind: finding.askImpact });
    if (comment) {
      const names = finding.serviceKeys.map((k) => getSystem(ctx.map, k)?.name ?? k).join(', ');
      await addComment(
        issue.key,
        [
          `Clean Close: this ${type} touches ${names}, which feeds the ${monthName(finding.periodId)} close (${finding.closeAreas.join(', ')}).`,
          'Finance needs a few facts to keep the close on track. Please answer the impact questions in the Clean Close panel on this work item (records affected, dates, whether a correction is planned).',
        ],
        as
      ).catch(unlessAuth((e) => console.warn(`Comment on ${issue.key} failed: ${e.message}`)));
    }
  }
  return finding;
}

export async function answerImpact(issueKey, answer, accountId) {
  const finding = await repo.getFinding(issueKey);
  if (!finding) throw new Error('This work item has no open impact question.');
  const result = validateAnswer(finding.askImpact, answer);
  if (!result.ok) return { ok: false, errors: result.errors };
  const summary = summarizeAnswer(result.value);
  await repo.answerImpactQuestion(issueKey, finding.periodId, finding.askImpact, result.value, summary, accountId);
  await repo.appendEvent('impact_answered', issueKey, { summary, by: accountId });
  return { ok: true, summary };
}

/* ------------------------------------------------------------------ */
/* Changes (engineering work items)                                    */
/* ------------------------------------------------------------------ */

/** Read the graph as the user, evaluate the change, and store the result. */
export async function evaluateEngineeringItem(issue, cloudId, ctx) {
  const graph = await engineeringForWorkItem(cloudId, issue.id);
  const signoffs = await repo.listSignoffs(issue.key);
  const change = changeFromWorkItem(ctx.map, issue, graph, signoffs);
  const evaluated = evaluateChange(change, ctx);
  // Only engineering work is a change; incidents and finance tasks never are.
  const isEngineering = ctx.settings.engineeringProjectKeys.includes(issue.fields?.project?.key);
  if (!isEngineering) {
    if (await repo.getChange(issue.key)) await repo.deleteChange(issue.key);
  } else if (evaluated.inScope && (evaluated.deployedAt || evaluated.needsSignoff)) {
    const before = await repo.getChange(issue.key);
    await repo.upsertChange(evaluated, change, issue.fields?.summary);
    const key = (r) => (r?.exceptions ?? []).map((e) => e.rule).sort().join(',');
    if (!before || key(before) !== key(evaluated)) {
      await repo.appendEvent('change_evaluated', issue.key, { exceptions: evaluated.exceptions.map((e) => e.rule), deployedAt: evaluated.deployedAt });
    }
  }
  return { change, evaluated, graph };
}

export async function signOff(issueKey, accountId, ctx) {
  if (!ctx.policy.controllerIds.includes(accountId)) throw new Error('Only a controller can sign off changes during the close.');
  await repo.addSignoff(issueKey, accountId, 'controller', 'approved');
  await repo.appendEvent('controller_signoff', issueKey, { by: accountId });
}

/** Re-read recent engineering work items in mapped projects (as the user). */
export async function refreshChanges(cloudId, ctx, { max = 20, budgetMs = 18000, concurrency = 4 } = {}) {
  const keys = ctx.settings.engineeringProjectKeys;
  if (!keys.length) return { checked: 0, total: 0, complete: true };
  const since = focusClose(ctx).start;
  const issues = await searchIssues(`project in (${keys.join(',')}) AND updated >= "${since}" ORDER BY updated DESC`, 'app', max);
  // Resolvers stop at 25 s; stay inside a budget and report what's left.
  const deadline = Date.now() + budgetMs;
  let checked = 0;
  let next = 0;
  const worker = async () => {
    while (next < issues.length && Date.now() < deadline) {
      const issue = issues[next++];
      try {
        await evaluateEngineeringItem(issue, cloudId, ctx);
        checked += 1;
      } catch (e) {
        if (isAuthError(e)) throw e;
        console.warn(`Refresh ${issue.key}: ${e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  return { checked, total: issues.length, complete: checked === issues.length };
}

/* ------------------------------------------------------------------ */
/* Read models for the UI                                              */
/* ------------------------------------------------------------------ */

async function taskRisksFor(periodId) {
  const [tasks, findings, impacts] = await Promise.all([repo.listCloseTasks(periodId), repo.listFindings(periodId), repo.listImpacts(periodId)]);
  const impactBy = Object.fromEntries(impacts.map((i) => [i.issueKey, i]));
  const titleBy = Object.fromEntries(findings.map((f) => [f.key, f.title]));
  const risks = closeTaskRisks(tasks, findings).map((r, i) => ({
    ...r,
    title: tasks[i].title,
    reasons: r.reasons.map((x) => ({ ...x, title: titleBy[x.key], impact: impactBy[x.key]?.summary ?? null })),
  }));
  return { tasks: risks, findings: findings.map((f) => ({ ...f, impact: impactBy[f.key]?.summary ?? null })) };
}

export async function cockpit(ctx) {
  const close = focusClose(ctx);
  const [{ tasks, findings }, changes] = await Promise.all([taskRisksFor(close.periodId), repo.listChangesFor(close.periodId)]);
  const frozen = close.running ? [...ctx.map.byKey.values()].filter((s) => s.financiallySignificant).map((s) => s.name) : [];
  return {
    seeded: Boolean(ctx.settings.seededAt),
    close: { ...close, label: monthName(close.periodId) },
    frozen,
    tasks,
    findings,
    changes: changes.map((c) => ({ ref: c.ref, title: c.title, deployedAt: c.deployedAt, duringClose: c.duringClose, exceptions: c.exceptions, needsSignoff: c.evaluated?.needsSignoff ?? false })),
    counts: {
      atRisk: tasks.filter((t) => t.state !== 'ok').length,
      exceptions: changes.reduce((n, c) => n + c.exceptions.filter((x) => x.severity !== 'low').length, 0),
      openQuestions: findings.filter((f) => !f.impact).length,
    },
  };
}

/** What the issue panel shows, depending on what the work item is. */
export async function panel(issueKey, cloudId, accountId, ctx) {
  const issue = await getIssue(issueKey, 'user');
  const close = { ...focusClose(ctx) };
  close.label = monthName(close.periodId);
  const base = { issueKey, close, isController: ctx.policy.controllerIds.includes(accountId) };

  const task = await repo.getCloseTask(issueKey);
  if (task) {
    const { tasks } = await taskRisksFor(task.periodId);
    const risk = tasks.find((t) => t.taskKey === issueKey);
    return { ...base, mode: 'close-task', task, risk };
  }

  const type = classify(issue);
  if (type === 'incident' || type === 'bug') {
    const finding = (await repo.getFinding(issueKey)) ?? (await processWorkItem(issue, ctx, { comment: false, as: 'user' }));
    if (finding) {
      const impact = await repo.getImpact(issueKey);
      // A bug fix is also a change: show its control checks when it has shipped.
      const shipped = type === 'bug' ? await evaluateEngineeringItem(issue, cloudId, ctx).catch(unlessAuth(null)) : null;
      if (type === 'incident' && (await repo.getChange(issueKey))) await repo.deleteChange(issueKey);
      return {
        ...base,
        mode: 'finding',
        finding,
        questions: questionsFor(finding.askImpact),
        impact,
        evaluated: shipped?.evaluated?.deployedAt ? shipped.evaluated : null,
      };
    }
  }

  const services = servicesForIssue(ctx.map, issue);
  if (!services.some((k) => getSystem(ctx.map, k)?.financiallySignificant)) return { ...base, mode: 'unmapped' };

  const { evaluated, change } = await evaluateEngineeringItem(issue, cloudId, ctx);
  const freeze = services.map((k) => freezeStatus(k, ctx.now, ctx)).find((f) => f.frozen) ?? null;
  return {
    ...base,
    mode: 'change',
    evaluated,
    change: { deployments: change.deployments, tests: change.tests, pullRequests: change.pullRequests, approvals: change.approvals },
    freeze,
    services: services.map((k) => getSystem(ctx.map, k)?.name ?? k),
  };
}

export async function setupData(ctx) {
  const { systems, dependencies } = await repo.listSystems();
  return { settings: ctx.settings, systems, dependencies, close: focusClose(ctx), events: await repo.listEvents(15) };
}

/* ------------------------------------------------------------------ */
/* Demo seeder                                                         */
/* ------------------------------------------------------------------ */

const PROJECT_TEMPLATES = {
  business: 'com.atlassian.jira-core-project-templates:jira-core-simplified-task-tracking',
  software: 'com.pyxis.greenhopper.jira:gh-simplified-kanban-classic',
};

/** Find a project, or create it (as the app, else as the admin running setup). */
async function ensureProject({ key, name, type }, accountId, log) {
  const existing = await getProject(key, 'app');
  if (existing) return { project: existing, created: false };
  const fields = {
    key,
    name,
    projectTypeKey: type,
    projectTemplateKey: PROJECT_TEMPLATES[type],
    leadAccountId: accountId,
    assigneeType: 'UNASSIGNED',
    description: 'Clean Close demo data (fictional company: Kitepoint Analytics).',
  };
  const create = async (as) => {
    try {
      await createProject(fields, as);
    } catch (e) {
      // Project names are unique per site: fall back to "Name (KEY)".
      if (e.status === 400 && /projectName/.test(e.message) && fields.name === name) {
        fields.name = `${name} (${key})`;
        await createProject(fields, as);
      } else throw e;
    }
  };
  try {
    await create('app');
  } catch (appError) {
    if (appError.status !== 401 && appError.status !== 403) throw appError;
    try {
      await create('user');
    } catch (userError) {
      if (isAuthError(userError)) throw userError;
      throw new Error(
        `Couldn't create the ${key} project (${userError.message}). Create a ${type} project named "${name}" with key ${key}, then load the demo again.`
      );
    }
  }
  log.push(`Created project ${key} (${fields.name}).`);
  return { project: await getProject(key, 'app'), created: true };
}

/** The first of `names` the project has (in the order given), else any standard type. */
const typeId = (types, ...names) => {
  for (const n of names) {
    const hit = types.find((t) => t.name.toLowerCase() === n.toLowerCase());
    if (hit) return hit.id;
  }
  return types.find((t) => !t.subtask)?.id;
};

async function findBySummary(projectKey, summary) {
  const escaped = summary.replace(/"/g, '\\"');
  const hits = await searchIssues(`project = ${projectKey} AND summary ~ "\\"${escaped}\\""`, 'app', 5);
  return hits.find((i) => i.fields.summary === summary) ?? null;
}

const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
function projectKey(value, fallback) {
  const key = String(value ?? fallback).trim().toUpperCase();
  if (!PROJECT_KEY.test(key)) throw new Error(`"${value}" isn't a valid Jira project key (2–10 letters or digits, starting with a letter).`);
  return key;
}

/**
 * Load the Kitepoint Analytics demo: systems map, calendar and policy, a
 * finance close project with this close's tasks, the billing team's
 * engineering project and work, a billing incident, and sample dev data when
 * the site has no real dev tools. Safe to run more than once.
 */
export async function seedDemo(accountId, cloudId, options = {}) {
  const log = [];
  const phase = options.phase ?? 'finance';
  const finKey = projectKey(options.financeKey, DEMO.financeProject.key);
  const engKey = projectKey(options.engineeringKey, DEMO.engineeringProjectKey);
  if (finKey === engKey) throw new Error('Use different keys for the finance and engineering projects.');

  let ctx = await loadContext();
  // Switching the demo to other projects starts Clean Close's own records fresh.
  const prevFin = ctx.settings.financeProjectKey;
  const prevEng = ctx.settings.engineeringProjectKeys?.[0];
  if (phase === 'finance' && prevFin && (prevFin !== finKey || prevEng !== engKey)) {
    await repo.resetAll();
    log.push(`Switched the demo from ${prevFin}/${prevEng} to ${finKey}/${engKey}: cleared Clean Close's own records (Jira projects and work items are untouched).`);
    ctx = await loadContext();
  }
  const systems = DEMO.systems.map((sys) =>
    sys.serviceKey === 'billing' ? { ...sys, aliases: [...new Set([...sys.aliases, engKey])] } : sys
  );
  await repo.replaceSystemsMap(systems, DEMO.dependencies);
  await repo.saveSettings({
    calendar: ctx.settings.calendar,
    policy: { ...ctx.settings.policy, controllerIds: [accountId] },
    financeProjectKey: finKey,
    engineeringProjectKeys: [engKey],
  });
  if (phase === 'finance') log.push('Saved systems map (5 services, 4 financially significant) and close policy; you are the controller.');
  ctx = await loadContext();
  const close = focusClose(ctx);
  if (phase === 'engineering') return seedEngineering({ accountId, engKey, ctx, close, log });

  // Finance close project and tasks.
  await ensureProject({ key: finKey, name: DEMO.financeProject.name, type: 'business' }, accountId, log);
  const finTypes = await issueTypesFor(finKey, 'app');
  let tasksCreated = 0;
  for (const t of DEMO.closeTasks) {
    const summary = `${monthName(close.periodId)} close · ${t.title}`;
    let issue = await findBySummary(finKey, summary);
    if (!issue) {
      const created = await createIssue(
        { project: { key: finKey }, issuetype: { id: typeId(finTypes, 'Task') }, summary, description: adf(t.description), labels: ['month-end-close'] },
        'app'
      );
      issue = { key: created.key };
      tasksCreated += 1;
    }
    await repo.upsertCloseTask({ taskKey: issue.key, periodId: close.periodId, closeArea: t.closeArea, title: t.title });
  }
  log.push(`${monthName(close.periodId)} close tasks ready in ${finKey} (${tasksCreated} created).`);
  return { log, next: 'engineering' };
}

/** Phase 2: the billing team's project, work, incident, findings and sample dev data. */
async function seedEngineering({ accountId, engKey, ctx, close, log }) {
  // The billing team's engineering project and work items.
  await ensureProject({ key: engKey, name: 'Kitepoint Billing', type: 'software' }, accountId, log);
  const engTypes = await issueTypesFor(engKey, 'app');
  // Work items Clean Close created carry this label; only they get sample dev data,
  // so a site with real GitHub/Bitbucket data is never mixed with samples.
  const DEMO_LABEL = 'clean-close-demo';
  const legacySamples = new Set(ctx.settings.sampleDevItems ?? []);
  const sampleKeys = new Set();
  const engineering = [];
  for (const item of DEMO.engineering) {
    let issue = await findBySummary(engKey, item.summary);
    if (!issue) {
      const created = await createIssue(
        {
          project: { key: engKey },
          issuetype: { id: typeId(engTypes, item.type, 'Task') },
          summary: item.summary,
          description: adf(item.description),
          labels: ['billing-service', DEMO_LABEL],
        },
        'app'
      );
      issue = { key: created.key, fields: { labels: ['billing-service', DEMO_LABEL], issuetype: { name: item.type } } };
    }
    const labels = issue.fields?.labels ?? [];
    if (labels.includes(DEMO_LABEL) || legacySamples.has(issue.key)) {
      sampleKeys.add(issue.key);
      const fix = {};
      if (!labels.includes(DEMO_LABEL)) fix.labels = [...labels, DEMO_LABEL];
      if (issue.fields?.issuetype?.name !== item.type) {
        const wanted = typeId(engTypes, item.type);
        if (wanted) fix.issuetype = { id: wanted };
      }
      if (Object.keys(fix).length) await editIssue(issue.key, fix, 'app');
    }
    engineering.push({ ...item, key: issue.key });
  }
  log.push(`Billing engineering work ready in ${engKey}: ${engineering.map((e) => e.key).join(', ')}.`);

  // The billing incident: in a JSM project with an Incident type if there is one, else in the engineering project.
  let incidentProject = engKey;
  let incidentType = typeId(engTypes, 'Bug');
  const jsm = (await getProject(DEMO.incidentProjectKey, 'app')) && (await issueTypesFor(DEMO.incidentProjectKey, 'app'));
  const jsmIncident = jsm && jsm.find((t) => /incident/i.test(t.name));
  if (jsmIncident) {
    incidentProject = DEMO.incidentProjectKey;
    incidentType = jsmIncident.id;
  }
  let incident = await findBySummary(incidentProject, DEMO.incident.summary);
  if (!incident) {
    const created = await createIssue(
      {
        project: { key: incidentProject },
        issuetype: { id: incidentType },
        summary: DEMO.incident.summary,
        description: adf(DEMO.incident.description),
        labels: jsmIncident ? ['billing-service'] : ['billing-service', 'incident'],
      },
      'app'
    );
    log.push(`Created incident ${created.key} in ${incidentProject}: ${DEMO.incident.summary}`);
    incident = { key: created.key };
  }

  // Evaluate incidents and bugs.
  const candidates = [await getIssue(incident.key, 'app'), ...(await searchIssues(`project = ${engKey} ORDER BY key`, 'app', 50))];
  let findings = 0;
  for (const issue of candidates) {
    if (await processWorkItem(issue, ctx, { comment: true, as: 'app' })) findings += 1;
  }
  log.push(`Evaluated incidents and bugs: ${findings} finding(s) on financially significant services.`);

  // Sample dev data, only for work items Clean Close created (never on top of real GitHub data).
  const samples = engineering.filter((e) => sampleKeys.has(e.key));
  let pendingGraph = false;
  if (samples.length) {
    const pushed = await pushDevData(samples, close, ctx.now);
    await repo.saveSettings({ sampleDevItems: [...sampleKeys] });
    log.push(
      `Sent sample engineering data to Jira: ${pushed.pullRequests} pull requests, ${pushed.builds} builds, ${pushed.deployments} deployments` +
        (pushed.problems.length ? ` (${pushed.problems.length} rejected; see logs)` : '') +
        '. Jira takes a few seconds to index it.'
    );
    pendingGraph = true;
  } else {
    log.push(`${engKey} already has its own work items, so no sample dev data was added; changes come from your connected dev tools.`);
  }

  await repo.saveSettings({ seededAt: new Date().toISOString() });
  await repo.appendEvent('demo_seeded', null, { by: accountId, engineeringKey: engKey, sampleDevItems: samples.map((e) => e.key) });
  return { log, pendingGraph };
}

export async function resetDemo() {
  await ensureSchema();
  await repo.resetAll();
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Evidence packs                                                      */
/* ------------------------------------------------------------------ */

/** Past packs for the close in focus, and where a new one can be published. */
export async function evidencePacks(ctx) {
  const close = focusClose(ctx);
  const [packs, confluence] = await Promise.all([repo.listPacks(close.periodId), listSpaces()]);
  return { period: `${monthName(close.periodId)} close`, packs, confluence, spaceId: ctx.settings.evidenceSpaceId ?? null };
}

/**
 * Freeze the close's evidence into a hashed snapshot, save it, and publish it
 * as a Confluence page when a space is given (or was used before).
 */
export async function generateEvidencePack(ctx, { accountId = null, spaceId } = {}) {
  const close = { ...focusClose(ctx), label: monthName(focusClose(ctx).periodId) };
  const [{ tasks, findings }, changes, auditHead] = await Promise.all([
    taskRisksFor(close.periodId),
    repo.listChangesFor(close.periodId),
    repo.latestEventHash(),
  ]);
  const snapshot = buildSnapshot({
    close,
    tasks,
    findings,
    changes,
    auditHead,
    generatedAt: new Date().toISOString(),
    generatedBy: accountId,
    serviceName: (k) => getSystem(ctx.map, k)?.name ?? k,
  });
  const hash = hashSnapshot(snapshot);

  const space = spaceId ?? ctx.settings.evidenceSpaceId ?? null;
  let page = null;
  if (space) {
    page = await createPage(String(space), packTitle(snapshot), packToStorage(snapshot, hash, { siteUrl: await getSiteUrl().catch(() => '') }));
    if (space !== ctx.settings.evidenceSpaceId) await repo.saveSettings({ evidenceSpaceId: String(space) });
  }
  await repo.savePack({ periodId: close.periodId, hash, snapshot, pageId: page?.pageId, pageUrl: page?.url, createdBy: accountId });
  await repo.appendEvent('evidence_pack', close.periodId, { hash, pageId: page?.pageId ?? null });
  return { hash, period: snapshot.period, pageUrl: page?.url ?? null, totals: snapshot.totals };
}

/** Recompute a saved pack's hash from its snapshot. */
export async function verifyEvidencePack(id) {
  const pack = await repo.getPack(id);
  if (!pack) throw new Error('No such evidence pack.');
  const recomputed = hashSnapshot(pack.snapshot);
  return { id: pack.id, ok: recomputed === pack.hash, stored: pack.hash, recomputed };
}
