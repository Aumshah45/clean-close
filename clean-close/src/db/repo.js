/**
 * Repository: every read and write Clean Close makes to Forge SQL.
 * Resolvers and triggers call these instead of writing SQL inline.
 */
import { sql } from '@forge/sql';
import { chainEvent } from '../engine/audit.js';
import { buildSystemsMap } from '../engine/systems.js';
import { DEFAULT_CALENDAR } from '../engine/calendar.js';
import { DEFAULT_POLICY } from '../engine/rules.js';

const run = (query, ...params) => {
  const stmt = sql.prepare(query);
  return (params.length ? stmt.bindParams(...params) : stmt).execute();
};
const rowsOf = async (query, ...params) => (await run(query, ...params)).rows ?? [];

/** JSON columns can come back as strings or objects depending on the driver. */
const json = (v, fallback = null) => {
  if (v === null || v === undefined) return fallback;
  if (typeof v === 'string') {
    try {
      return JSON.parse(v);
    } catch {
      // JSON columns come back already decoded, so a stored string ("FIN") arrives bare.
      return v;
    }
  }
  return v;
};
const toSqlTime = (iso) => (iso ? new Date(iso).toISOString().slice(0, 23).replace('T', ' ') : null);
const fromSqlTime = (v) => (v ? new Date(`${String(v).replace(' ', 'T')}${String(v).endsWith('Z') ? '' : 'Z'}`).toISOString() : null);

/* ---------------- settings ---------------- */

export const DEFAULT_SETTINGS = Object.freeze({
  calendar: DEFAULT_CALENDAR,
  policy: DEFAULT_POLICY,
  financeProjectKey: null,
  engineeringProjectKeys: [],
  sampleDevItems: [], // work items whose dev data is Clean Close sample data
  seededAt: null,
  evidenceSpaceId: null, // Confluence space evidence packs are published to
});

export async function getSettings() {
  const rows = await rowsOf('SELECT k, v FROM settings');
  const stored = Object.fromEntries(rows.map((r) => [r.k, json(r.v)]));
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    calendar: { ...DEFAULT_CALENDAR, ...(stored.calendar ?? {}) },
    policy: { ...DEFAULT_POLICY, ...(stored.policy ?? {}) },
  };
}

export async function saveSettings(patch) {
  for (const [k, v] of Object.entries(patch)) {
    await run(
      'INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v), updated_at = CURRENT_TIMESTAMP(3)',
      k,
      JSON.stringify(v)
    );
  }
}

/* ---------------- systems map ---------------- */

export async function listSystems() {
  const systems = (await rowsOf('SELECT service_key, name, financially_significant, owner_team_id, aliases_json FROM systems ORDER BY name')).map((r) => ({
    serviceKey: r.service_key,
    name: r.name,
    financiallySignificant: Boolean(Number(r.financially_significant)),
    ownerTeamId: r.owner_team_id,
    aliases: json(r.aliases_json, []),
  }));
  const dependencies = (await rowsOf('SELECT service_key, close_area, close_task_template FROM dependencies ORDER BY id')).map((r) => ({
    serviceKey: r.service_key,
    closeArea: r.close_area,
    closeTaskTemplate: r.close_task_template,
  }));
  return { systems, dependencies };
}

export async function loadSystemsMap() {
  const { systems, dependencies } = await listSystems();
  return buildSystemsMap(systems, dependencies);
}

export async function replaceSystemsMap(systems, dependencies) {
  await run('DELETE FROM dependencies');
  await run('DELETE FROM systems');
  for (const s of systems) {
    await run(
      'INSERT INTO systems (service_key, name, financially_significant, owner_team_id, aliases_json) VALUES (?, ?, ?, ?, ?)',
      s.serviceKey,
      s.name,
      s.financiallySignificant ? 1 : 0,
      s.ownerTeamId ?? null,
      JSON.stringify(s.aliases ?? [])
    );
  }
  for (const d of dependencies) {
    await run('INSERT INTO dependencies (service_key, close_area, close_task_template) VALUES (?, ?, ?)', d.serviceKey, d.closeArea, d.closeTaskTemplate ?? null);
  }
}

/* ---------------- close tasks ---------------- */

export async function upsertCloseTask({ taskKey, periodId, closeArea, title }) {
  await run(
    'INSERT INTO close_tasks (task_key, period_id, close_area, title) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE period_id = VALUES(period_id), close_area = VALUES(close_area), title = VALUES(title)',
    taskKey,
    periodId,
    closeArea,
    title ?? null
  );
}

const mapTask = (r) => ({ key: r.task_key, periodId: r.period_id, closeArea: r.close_area, title: r.title });
export const listCloseTasks = async (periodId) => (await rowsOf('SELECT * FROM close_tasks WHERE period_id = ? ORDER BY task_key', periodId)).map(mapTask);
export const getCloseTask = async (taskKey) => (await rowsOf('SELECT * FROM close_tasks WHERE task_key = ?', taskKey)).map(mapTask)[0] ?? null;

/* ---------------- findings (incidents / bugs) ---------------- */

export async function upsertFinding(f, title) {
  await run(
    `INSERT INTO findings (issue_key, period_id, rule, state, title, service_keys_json, close_areas_json, window_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE period_id = VALUES(period_id), rule = VALUES(rule), state = VALUES(state), title = VALUES(title),
       service_keys_json = VALUES(service_keys_json), close_areas_json = VALUES(close_areas_json), window_json = VALUES(window_json),
       updated_at = CURRENT_TIMESTAMP(3)`,
    f.key,
    f.periodId,
    f.rule,
    f.state,
    title ?? null,
    JSON.stringify(f.serviceKeys),
    JSON.stringify(f.closeAreas),
    JSON.stringify(f.window ?? null)
  );
}

export const deleteFinding = (issueKey) => run('DELETE FROM findings WHERE issue_key = ?', issueKey);

const mapFinding = (r) => ({
  key: r.issue_key,
  periodId: r.period_id,
  rule: r.rule,
  state: r.state,
  title: r.title,
  serviceKeys: json(r.service_keys_json, []),
  closeAreas: json(r.close_areas_json, []),
  window: json(r.window_json),
  askImpact: r.rule === 'BUG_ON_FINANCIAL_DATA' ? 'bug' : 'incident',
});
export const listFindings = async (periodId) => (await rowsOf('SELECT * FROM findings WHERE period_id = ? ORDER BY updated_at DESC', periodId)).map(mapFinding);
export const getFinding = async (issueKey) => (await rowsOf('SELECT * FROM findings WHERE issue_key = ?', issueKey)).map(mapFinding)[0] ?? null;

/* ---------------- impact questions ---------------- */

export async function ensureImpactQuestion(issueKey, periodId, kind) {
  await run(
    `INSERT INTO impact_questions (issue_key, period_id, kind, questions_json) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE kind = VALUES(kind)`,
    issueKey,
    periodId,
    kind,
    JSON.stringify({ kind })
  );
}

export async function answerImpactQuestion(issueKey, periodId, kind, value, summary, accountId) {
  await run(
    `INSERT INTO impact_questions (issue_key, period_id, kind, questions_json, answer_json, summary, answered_by, answered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE answer_json = VALUES(answer_json), summary = VALUES(summary), answered_by = VALUES(answered_by), answered_at = CURRENT_TIMESTAMP(3)`,
    issueKey,
    periodId,
    kind,
    JSON.stringify({ kind }),
    JSON.stringify(value),
    summary,
    accountId
  );
}

const mapImpact = (r) => ({
  issueKey: r.issue_key,
  periodId: r.period_id,
  kind: r.kind,
  answer: json(r.answer_json),
  summary: r.summary,
  answeredBy: r.answered_by,
  answeredAt: fromSqlTime(r.answered_at),
});
export const getImpact = async (issueKey) => (await rowsOf('SELECT * FROM impact_questions WHERE issue_key = ? ORDER BY id DESC LIMIT 1', issueKey)).map(mapImpact)[0] ?? null;
export const listImpacts = async (periodId) => (await rowsOf('SELECT * FROM impact_questions WHERE period_id = ?', periodId)).map(mapImpact);

/* ---------------- changes ---------------- */

/** Remove a stored change (e.g. an incident that was wrongly recorded as one). */
export const deleteChange = (ref) => run('DELETE FROM changes WHERE change_ref = ?', ref);

export async function upsertChange(evaluated, change, title) {
  const first = (change.approvals ?? []).find((a) => a.decision === 'approved');
  await run(
    `INSERT INTO changes (change_ref, service_key, period_id, source, requested_by, approved_by, approved_at, test_ref, deployed_by, deployed_at,
                          exceptions_json, title, during_close, evaluated_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE service_key = VALUES(service_key), period_id = VALUES(period_id), source = VALUES(source), requested_by = VALUES(requested_by),
       approved_by = VALUES(approved_by), approved_at = VALUES(approved_at), test_ref = VALUES(test_ref), deployed_by = VALUES(deployed_by),
       deployed_at = VALUES(deployed_at), exceptions_json = VALUES(exceptions_json), title = VALUES(title), during_close = VALUES(during_close),
       evaluated_json = VALUES(evaluated_json), updated_at = CURRENT_TIMESTAMP(3)`,
    evaluated.ref,
    evaluated.serviceKeys[0] ?? '',
    evaluated.periodId ?? 'unshipped',
    change.source ?? 'work-item',
    change.authorId ?? null,
    first?.userId ?? null,
    toSqlTime(first?.at),
    (change.tests ?? []).find((t) => t.status === 'passed')?.ref ?? null,
    evaluated.deployedBy ?? null,
    toSqlTime(evaluated.deployedAt),
    JSON.stringify(evaluated.exceptions),
    title ?? null,
    evaluated.duringClose,
    JSON.stringify({ evaluated, change })
  );
}

const mapChange = (r) => {
  const blob = json(r.evaluated_json, {});
  return { ref: r.change_ref, title: r.title, periodId: r.period_id, duringClose: r.during_close, deployedAt: fromSqlTime(r.deployed_at), exceptions: json(r.exceptions_json, []), ...blob };
};
export const listChangesFor = async (periodId) =>
  (await rowsOf('SELECT * FROM changes WHERE period_id = ? OR during_close = ? ORDER BY deployed_at', periodId, periodId)).map(mapChange);
export const getChange = async (ref) => (await rowsOf('SELECT * FROM changes WHERE change_ref = ?', ref)).map(mapChange)[0] ?? null;

/* ---------------- sign-offs ---------------- */

export const addSignoff = (changeRef, userId, role, decision = 'approved') =>
  run('INSERT INTO signoffs (change_ref, user_id, role, decision) VALUES (?, ?, ?, ?)', changeRef, userId, role, decision);

export const listSignoffs = async (changeRef) =>
  (await rowsOf('SELECT * FROM signoffs WHERE change_ref = ? ORDER BY at', changeRef)).map((r) => ({
    userId: r.user_id,
    role: r.role,
    decision: r.decision,
    at: fromSqlTime(r.at),
  }));

/* ---------------- audit trail ---------------- */

export async function appendEvent(kind, subjectRef, payload) {
  const [last] = await rowsOf('SELECT hash FROM events ORDER BY id DESC LIMIT 1');
  const occurredAt = new Date().toISOString();
  const e = chainEvent(last?.hash ?? null, { occurredAt, kind, subjectRef, payload });
  await run(
    'INSERT INTO events (occurred_at, kind, subject_ref, payload_json, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?)',
    toSqlTime(occurredAt),
    kind,
    subjectRef ?? null,
    JSON.stringify(payload ?? null),
    e.prevHash,
    e.hash
  );
  return e;
}

// Forge SQL can't bind LIMIT, so clamp to a safe integer and inline it.
export const listEvents = async (limit = 50) =>
  (await rowsOf(`SELECT * FROM events ORDER BY id DESC LIMIT ${Math.max(1, Math.min(500, Math.trunc(Number(limit)) || 50))}`)).map((r) => ({
    occurredAt: fromSqlTime(r.occurred_at),
    kind: r.kind,
    subjectRef: r.subject_ref,
    payload: json(r.payload_json),
    hash: r.hash,
  }));

/* ---------------- evidence packs ---------------- */

export const latestEventHash = async () => (await rowsOf('SELECT hash FROM events ORDER BY id DESC LIMIT 1'))[0]?.hash ?? null;

export async function savePack({ periodId, kind = 'evidence', pageId = null, pageUrl = null, hash, snapshot, createdBy = null }) {
  await run(
    'INSERT INTO packs (period_id, kind, page_id, page_url, snapshot_hash, snapshot_json, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    periodId,
    kind,
    pageId,
    pageUrl,
    hash,
    JSON.stringify(snapshot),
    createdBy
  );
}

const mapPack = (r, withSnapshot) => ({
  id: Number(r.id),
  periodId: r.period_id,
  pageId: r.page_id,
  pageUrl: r.page_url,
  hash: r.snapshot_hash,
  createdBy: r.created_by,
  createdAt: fromSqlTime(r.created_at),
  ...(withSnapshot ? { snapshot: json(r.snapshot_json) } : { totals: json(r.snapshot_json)?.totals ?? null }),
});
export const listPacks = async (periodId) =>
  (await rowsOf('SELECT * FROM packs WHERE period_id = ? ORDER BY id DESC LIMIT 10', periodId)).map((r) => mapPack(r, false));
export const getPack = async (id) => (await rowsOf('SELECT * FROM packs WHERE id = ?', Number(id))).map((r) => mapPack(r, true))[0] ?? null;

/* ---------------- demo reset ---------------- */

export async function resetAll() {
  for (const t of ['dependencies', 'systems', 'settings', 'close_tasks', 'findings', 'impact_questions', 'changes', 'signoffs', 'task_risks', 'events', 'packs']) {
    await run(`DELETE FROM ${t}`);
  }
}
