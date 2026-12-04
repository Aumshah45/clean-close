import Resolver from '@forge/resolver';
import { applyMigrations, ensureSchema, sql } from './db/index.js';
import * as svc from './service.js';
import { getIssue, isAuthError } from './jira.js';
import * as rovo from './rovo.js';

const resolver = new Resolver();

/** Wrap a resolver so failures come back as { error } the UI can show. */
const safe = (fn) => async (req) => {
  try {
    return await fn(req);
  } catch (error) {
    // Forge turns this error into its "Allow access" consent prompt; never swallow it.
    if (isAuthError(error)) {
      console.error('Consent requested by', error.stack);
      throw error;
    }
    console.error(error);
    return { error: error.message ?? String(error) };
  }
};

/** Health check: UI → backend → Forge SQL. */
resolver.define(
  'getStatus',
  safe(async ({ context }) => {
    await ensureSchema();
    const { rows } = await sql.prepare('SELECT COUNT(*) AS count FROM systems').execute();
    return {
      module: context.moduleKey,
      systemsMapped: Number(rows[0]?.count ?? 0),
      issueKey: context.extension?.issue?.key ?? null,
      projectKey: context.extension?.project?.key ?? null,
    };
  })
);

/* ---------- issue panel ---------- */

resolver.define(
  'getPanel',
  safe(async ({ context }) => {
    const ctx = await svc.loadContext();
    if (!ctx.settings.seededAt && !ctx.map.byKey.size) return { mode: 'not-configured' };
    return svc.panel(context.extension.issue.key, context.cloudId, context.accountId, ctx);
  })
);

resolver.define(
  'answerImpact',
  safe(async ({ payload, context }) => svc.answerImpact(context.extension.issue.key, payload.answer, context.accountId))
);

resolver.define(
  'signOff',
  safe(async ({ context }) => {
    const ctx = await svc.loadContext();
    await svc.signOff(context.extension.issue.key, context.accountId, ctx);
    return svc.panel(context.extension.issue.key, context.cloudId, context.accountId, await svc.loadContext());
  })
);

/* ---------- close cockpit ---------- */

resolver.define(
  'getCockpit',
  safe(async () => svc.cockpit(await svc.loadContext()))
);

resolver.define(
  'refreshChanges',
  safe(async ({ context }) => {
    const ctx = await svc.loadContext();
    const result = await svc.refreshChanges(context.cloudId, ctx);
    return { ...result, cockpit: await svc.cockpit(ctx) };
  })
);

/* ---------- evidence packs (cockpit) ---------- */

resolver.define(
  'getEvidencePacks',
  safe(async () => svc.evidencePacks(await svc.loadContext()))
);

resolver.define(
  'generateEvidencePack',
  safe(async ({ payload, context }) => svc.generateEvidencePack(await svc.loadContext(), { accountId: context.accountId, spaceId: payload?.spaceId || null }))
);

resolver.define(
  'verifyEvidencePack',
  safe(async ({ payload }) => svc.verifyEvidencePack(payload?.id))
);

/* ---------- setup (admin page; only Jira admins can open it) ---------- */

const adminOnly = (fn) =>
  safe(async (req) => {
    if (req.context.moduleKey !== 'cc-setup') throw new Error('Setup actions are only available from the Clean Close setup page.');
    return fn(req);
  });

resolver.define(
  'getSetup',
  adminOnly(async () => svc.setupData(await svc.loadContext()))
);

resolver.define(
  'seedDemo',
  adminOnly(async ({ payload, context }) => svc.seedDemo(context.accountId, context.cloudId, payload ?? {}))
);

/** After the seeder pushes sample dev data: read it back once Jira has indexed it. */
resolver.define(
  'refreshDemoChanges',
  adminOnly(async ({ context }) => {
    const ctx = await svc.loadContext();
    return svc.refreshChanges(context.cloudId, ctx, { budgetMs: 19000 });
  })
);

resolver.define(
  'resetDemo',
  adminOnly(async () => svc.resetDemo())
);

export const handler = resolver.getDefinitions();

/* ---------- triggers ---------- */

/** Lifecycle trigger: runs on install and on every upgrade. */
export async function migrate() {
  const applied = await applyMigrations();
  console.log(`Clean Close migrations applied: ${applied.length ? applied.join(', ') : 'none'}`);
}

/** Product trigger: a work item was created or updated. */
export async function onIssue(event) {
  const key = event?.issue?.key;
  if (!key) return;
  try {
    const ctx = await svc.loadContext();
    if (!ctx.map.byKey.size) return; // not configured yet
    const issue = await getIssue(key, 'app');
    await svc.processWorkItem(issue, ctx, { comment: true, as: 'app' });
  } catch (error) {
    console.error(`onIssue ${key}: ${error.message}`);
  }
}

/* ---------- Rovo actions ---------- */

const rovoSafe = (fn) => async (payload) => {
  try {
    return await fn(payload);
  } catch (error) {
    console.error('Rovo action failed', error);
    return { status: 'error', message: `Clean Close couldn't read its data: ${error.message}` };
  }
};

export const rovoCloseStatus = rovoSafe(() => rovo.closeStatus());
export const rovoCheckItem = rovoSafe((payload) => rovo.checkItem(payload));
export const rovoPendingSignoffs = rovoSafe(() => rovo.pendingSignoffs());
export const rovoBuildEvidencePack = rovoSafe((payload) => rovo.buildEvidencePack(payload));
