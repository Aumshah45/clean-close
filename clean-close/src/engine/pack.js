/**
 * Evidence packs. One frozen record per close, for the controller and the
 * auditors:
 * - a close memo: which close tasks engineering put at risk, why, and what
 *   engineering said about the impact;
 * - the ITGC change list: every production change to a financially significant
 *   system in the period, with its request, approvals, test and deployment
 *   evidence, the segregation-of-duties check and any exceptions.
 *
 * The snapshot is plain data hashed with SHA-256 over canonical JSON, so
 * anyone holding it can recompute the hash. The Confluence page is a rendering
 * of the snapshot; the hash on the page identifies the snapshot behind it.
 *
 * Pure functions: no Forge calls, so all of it is unit-tested.
 */
import { canonicalJson, sha256 } from './audit.js';
import { RULE_LABEL, STATE_LABEL, exceptionLabel } from './labels.js';

export const PACK_VERSION = 1;

const ts = (iso) => Date.parse(iso);
const SOD_RULES = new Set(['SELF_APPROVAL', 'DEPLOYER_IS_APPROVER']);

/** Segregation of duties, as a one-word result an auditor can scan. */
export function sodResult(evaluated) {
  const rules = new Set((evaluated.exceptions ?? []).map((x) => x.rule));
  if ([...rules].some((r) => SOD_RULES.has(r))) return 'fail';
  if (!(evaluated.independentApprovers ?? []).length) return 'no approval';
  if (rules.has('APPROVER_UNVERIFIED')) return 'not verifiable';
  return 'pass';
}

/** One row of the ITGC change list. */
export function changeEvidence(stored, serviceName = (k) => k) {
  const evaluated = stored.evaluated ?? {};
  const change = stored.change ?? {};
  const deployedAt = evaluated.deployedAt ?? stored.deployedAt ?? null;
  const exceptions = (stored.exceptions ?? evaluated.exceptions ?? []).map((x) => ({ severity: x.severity, check: exceptionLabel(x), detail: x.message }));
  const serious = exceptions.some((x) => x.severity !== 'low');
  const passedBefore = (change.tests ?? []).some((t) => t.status === 'passed' && deployedAt && ts(t.at) <= ts(deployedAt));
  return {
    key: stored.ref,
    title: stored.title ?? change.title ?? '',
    services: (evaluated.serviceKeys ?? change.serviceKeys ?? []).map(serviceName),
    deployedToProduction: deployedAt,
    duringClose: Boolean(stored.duringClose ?? evaluated.duringClose),
    pullRequests: (change.pullRequests ?? []).map((p) => ({ title: p.title, status: p.status, url: p.url ?? null, author: p.author ?? null })),
    approvals: (change.approvals ?? [])
      .filter((a) => a.decision === 'approved')
      .map((a) => ({
        accountId: a.verified === false || String(a.userId).startsWith('unlinked:') ? null : a.userId,
        name: a.name ?? null,
        via: a.source === 'clean-close' ? 'Clean Close sign-off' : 'Pull request review',
        role: a.role ?? null,
        at: a.at ?? null,
        independent: (evaluated.independentApprovers ?? []).includes(a.userId),
      })),
    tests: { passedBeforeProduction: passedBefore, runs: (change.tests ?? []).map((t) => t.ref) },
    deployments: (change.deployments ?? []).map((d) => ({ environment: d.environment, at: d.at, url: d.url ?? null })),
    segregationOfDuties: sodResult({ ...evaluated, exceptions: stored.exceptions ?? evaluated.exceptions }),
    exceptions,
    result: !exceptions.length ? 'clean' : serious ? 'exceptions' : 'notes only',
  };
}

/**
 * The pack snapshot. Everything the page shows comes from here.
 * @param {object} p
 * @param {{periodId, label, start, end}} p.close
 * @param {Array} p.tasks     close-task risks (with reasons, titles, impact answers)
 * @param {Array} p.findings  incidents and bugs (with impact answers)
 * @param {Array} p.changes   stored changes (repo.listChangesFor)
 */
export function buildSnapshot({ close, tasks, findings, changes, auditHead = null, generatedAt, generatedBy = null, serviceName }) {
  const rows = changes
    .filter((c) => c.deployedAt || c.evaluated?.deployedAt) // the population is what reached production
    .map((c) => changeEvidence(c, serviceName))
    .sort((a, b) => ts(a.deployedToProduction) - ts(b.deployedToProduction));
  return {
    kind: 'clean-close-evidence-pack',
    version: PACK_VERSION,
    periodId: close.periodId,
    period: `${close.label} close`,
    window: { start: close.start, end: close.end },
    generatedAt,
    generatedBy,
    auditHead,
    memo: {
      closeTasks: tasks.map((t) => ({
        key: t.taskKey,
        title: t.title ?? '',
        status: STATE_LABEL[t.state] ?? t.state,
        becauseOf: (t.reasons ?? []).map((r) => ({ key: r.key, title: r.title ?? '', why: RULE_LABEL[r.rule] ?? r.rule, engineeringAnswer: r.impact ?? null })),
      })),
      incidentsAndBugs: findings.map((f) => ({
        key: f.key,
        title: f.title ?? '',
        why: RULE_LABEL[f.rule] ?? f.rule,
        status: STATE_LABEL[f.state] ?? f.state,
        closeAreas: f.closeAreas ?? [],
        engineeringAnswer: f.impact ?? null,
      })),
    },
    changes: rows,
    totals: {
      closeTasks: tasks.length,
      closeTasksAtRisk: tasks.filter((t) => t.state !== 'ok').length,
      impactQuestionsUnanswered: findings.filter((f) => !f.impact).length,
      changes: rows.length,
      clean: rows.filter((r) => r.result === 'clean').length,
      withExceptions: rows.filter((r) => r.result === 'exceptions').length,
      retrospectiveApprovals: rows.filter((r) => r.exceptions.some((x) => x.check === 'Retrospective controller approval')).length,
    },
  };
}

export const hashSnapshot = (snapshot) => sha256(canonicalJson(snapshot));

/* ---------------- Confluence storage format ---------------- */

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const utc = (iso) => (iso ? `${new Date(iso).toISOString().slice(0, 16).replace('T', ' ')} UTC` : '—');
const dayOf = (iso) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');

const status = (title, colour) =>
  `<ac:structured-macro ac:name="status"><ac:parameter ac:name="colour">${colour}</ac:parameter><ac:parameter ac:name="title">${esc(title)}</ac:parameter></ac:structured-macro>`;
const panel = (kind, html) => `<ac:structured-macro ac:name="${kind}"><ac:rich-text-body>${html}</ac:rich-text-body></ac:structured-macro>`;
const user = (accountId) => `<ac:link><ri:user ri:account-id="${esc(accountId)}" /></ac:link>`;
const table = (head, rows) =>
  `<table><tbody><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

const STATE_COLOUR = { 'Possible misstatement': 'Red', 'At risk': 'Yellow', Watch: 'Blue', 'On track': 'Green' };
const SEVERITY_COLOUR = { high: 'Red', medium: 'Yellow', low: 'Grey', info: 'Blue' };
const RESULT = { clean: ['Clean', 'Green'], exceptions: ['Exceptions', 'Red'], 'notes only': ['Notes only', 'Grey'] };
const SOD = { pass: ['Pass', 'Green'], fail: ['Fail', 'Red'], 'no approval': ['No approval', 'Red'], 'not verifiable': ['Unverified', 'Yellow'] };

export const packTitle = (snapshot) => `Clean Close evidence pack · ${snapshot.period} · ${utc(snapshot.generatedAt)}`;

/** Render the snapshot as a Confluence page body (storage format). */
export function packToStorage(snapshot, hash, { siteUrl = '' } = {}) {
  const issue = (key) => (siteUrl ? `<a href="${esc(`${siteUrl.replace(/\/$/, '')}/browse/${key}`)}">${esc(key)}</a>` : esc(key));
  const link = (url, text) => (url ? `<a href="${esc(url)}">${esc(text)}</a>` : esc(text));
  const t = snapshot.totals;

  const memoTasks = table(
    ['Close task', 'Status', 'Because of', "Engineering's impact answer"],
    snapshot.memo.closeTasks.map((task) => [
      `${issue(task.key)} ${esc(task.title)}`,
      status(task.status, STATE_COLOUR[task.status] ?? 'Grey'),
      task.becauseOf.length ? task.becauseOf.map((r) => `<p>${issue(r.key)} ${esc(r.title)} <em>(${esc(r.why)})</em></p>`).join('') : '—',
      task.becauseOf.length ? task.becauseOf.map((r) => `<p>${issue(r.key)}: ${r.engineeringAnswer ? esc(r.engineeringAnswer) : '<em>not answered yet</em>'}</p>`).join('') : '—',
    ])
  );

  const findings = snapshot.memo.incidentsAndBugs.length
    ? table(
        ['Work item', 'Why it matters', 'Close areas', "Engineering's impact answer"],
        snapshot.memo.incidentsAndBugs.map((f) => [
          `${issue(f.key)} ${esc(f.title)}`,
          esc(f.why),
          esc(f.closeAreas.join(', ') || '—'),
          f.engineeringAnswer ? esc(f.engineeringAnswer) : '<em>not answered yet</em>',
        ])
      )
    : '<p>No incidents or bugs on financially significant systems in this period.</p>';

  const approvals = (c) =>
    c.approvals.length
      ? c.approvals
          .map((a) => {
            const who = a.accountId ? user(a.accountId) : esc(a.name ?? 'reviewer not linked to Atlassian');
            const role = a.role ? ` (${esc(a.role)})` : '';
            const at = a.at ? `, ${esc(utc(a.at))}` : '';
            const flag = a.independent ? '' : ' <em>not independent</em>';
            return `<p>${who}${role}: ${esc(a.via)}${at}${flag}</p>`;
          })
          .join('')
      : '<em>none</em>';

  const changes = snapshot.changes.length
    ? table(
        ['Change', 'Approvals', 'Tests before production', 'Production deployment', 'Segregation of duties', 'Result'],
        snapshot.changes.map((c) => {
          const [rt, rc] = RESULT[c.result];
          const [st, sc] = SOD[c.segregationOfDuties];
          const prod = c.deployments.find((d) => d.environment === 'production');
          return [
            `<p>${issue(c.key)} ${esc(c.title)}</p>${c.services.length ? `<p><em>${esc(c.services.join(', '))}</em></p>` : ''}${
              c.pullRequests.map((p) => `<p>${link(p.url, 'Pull request')} · ${esc(String(p.status).toLowerCase())}</p>`).join('') || '<p><em>no pull request</em></p>'
            }`,
            approvals(c),
            c.tests.passedBeforeProduction ? `${status('Yes', 'Green')}<p>${esc(c.tests.runs.join(', '))}</p>` : status('No', 'Red'),
            `<p>${link(prod?.url, utc(c.deployedToProduction))}</p>${c.duringClose ? status('During close', 'Yellow') : ''}`,
            status(st, sc),
            `${status(rt, rc)}${c.exceptions.map((x) => `<p>${status(x.severity, SEVERITY_COLOUR[x.severity] ?? 'Grey')} ${esc(x.check)}</p>`).join('')}`,
          ];
        })
      )
    : '<p>No production changes to financially significant systems in this period.</p>';

  const withExceptions = snapshot.changes.filter((c) => c.exceptions.length);
  const exceptionDetail = withExceptions.length
    ? `<ul>${withExceptions
        .map((c) => `<li>${issue(c.key)} ${esc(c.title)}<ul>${c.exceptions.map((x) => `<li><strong>${esc(x.severity.toUpperCase())}</strong> ${esc(x.check)}: ${esc(x.detail)}</li>`).join('')}</ul></li>`)
        .join('')}</ul>`
    : '<p>None.</p>';

  return [
    panel(
      'info',
      `<p><strong>${esc(snapshot.period)}</strong> (${esc(dayOf(snapshot.window.start))} – ${esc(dayOf(snapshot.window.end))}). Generated by Clean Close on ${esc(utc(snapshot.generatedAt))}${
        snapshot.generatedBy ? ` for ${user(snapshot.generatedBy)}` : ''
      }.</p><p>Clean Close never reads ledger amounts and does not certify controls. It assembles what engineering did to the systems behind the numbers, and the evidence for each change, using fixed rules. Auditors still test.</p>`
    ),
    '<h2>Summary</h2>',
    `<ul><li>${t.closeTasksAtRisk} of ${t.closeTasks} close tasks affected by engineering events; ${t.impactQuestionsUnanswered} impact question(s) still unanswered.</li>`,
    `<li>${t.changes} production change(s) to financially significant systems: ${t.clean} clean, ${t.withExceptions} with exceptions, ${t.retrospectiveApprovals} approved retrospectively by the controller.</li></ul>`,
    '<h2>Close memo</h2>',
    '<h3>Close tasks</h3>',
    memoTasks,
    '<h3>Incidents and bugs on financial systems</h3>',
    findings,
    '<h2>ITGC change list</h2>',
    '<p>Every production deployment of a change to a financially significant system in the period, with its control evidence.</p>',
    changes,
    '<h3>Exceptions in detail</h3>',
    exceptionDetail,
    '<h2>Integrity</h2>',
    `<p>Snapshot SHA-256: <code>${esc(hash)}</code></p>`,
    snapshot.auditHead ? `<p>Audit trail head at generation: <code>${esc(snapshot.auditHead)}</code></p>` : '',
    "<p>Clean Close keeps the snapshot this page was rendered from. Its <em>Verify</em> button in the close cockpit recomputes the hash; any change to the snapshot gives a different hash. The audit trail is hash-chained, so the head above pins every event recorded before this pack.</p>",
  ].join('');
}
