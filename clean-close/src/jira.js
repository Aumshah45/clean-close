/**
 * Thin wrappers over the Jira REST API. `as` is 'user' (resolvers acting for
 * the person in the UI, so Jira's own permission checks apply) or 'app'
 * (triggers, which have no user).
 */
import api, { route } from '@forge/api';

/** The user hasn't granted the app's (new) scopes yet; Forge prompts when this reaches the UI. */
export const isAuthError = (e) => e?.name === 'NEEDS_AUTHENTICATION_ERR';

/** Rethrow consent errors from a catch handler; otherwise return `fallback`. */
export const unlessAuth = (fallback) => (e) => {
  if (isAuthError(e)) throw e;
  return typeof fallback === 'function' ? fallback(e) : fallback;
};

const client = (as) => (as === 'app' ? api.asApp() : api.asUser());

async function call(as, r, init) {
  const res = await client(as).requestJira(r, init);
  if (res.status === 204) return null;
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = body?.errorMessages?.join('; ') || JSON.stringify(body?.errors ?? body) || res.statusText;
    const err = new Error(`Jira ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });

export const ISSUE_FIELDS = 'summary,issuetype,status,labels,components,project,created,resolutiondate,assignee,reporter';

/** Fetch one work item with the fields Clean Close needs. */
export const getIssue = (key, as = 'user') => call(as, route`/rest/api/3/issue/${key}?fields=${ISSUE_FIELDS}`);

/** Search with JQL (enhanced search endpoint). */
export async function searchIssues(jql, as = 'user', max = 50) {
  const body = await call(as, route`/rest/api/3/search/jql`, json({ jql, maxResults: max, fields: ISSUE_FIELDS.split(',') }));
  return body.issues ?? [];
}

/** The site's base URL, for links in Confluence pages. */
export const getSiteUrl = async () => (await call('app', route`/rest/api/3/serverInfo`))?.baseUrl ?? '';

export const getMyself = () => call('user', route`/rest/api/3/myself`);
export const getProject = async (key, as = 'user') => {
  try {
    return await call(as, route`/rest/api/3/project/${key}`);
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
};

export const createProject = (fields, as = 'user') => call(as, route`/rest/api/3/project`, json(fields));
export const createIssue = (fields, as = 'user') => call(as, route`/rest/api/3/issue`, json({ fields }));
export const editIssue = (key, fields, as = 'user') =>
  call(as, route`/rest/api/3/issue/${key}`, { ...json({ fields }), method: 'PUT' });
export const issueTypesFor = async (projectKey, as = 'user') =>
  (await call(as, route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`)).issueTypes ?? [];

/** Plain-text paragraph(s) as Atlassian Document Format. */
export const adf = (...paragraphs) => ({
  type: 'doc',
  version: 1,
  content: paragraphs.map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })),
});

export const addComment = (key, paragraphs, as = 'app') => call(as, route`/rest/api/3/issue/${key}/comment`, json({ body: adf(...paragraphs) }));

/**
 * What kind of work item this is, for the rules engine.
 * Incidents: JSM incident types, or anything labelled `incident`.
 */
export function classify(issue) {
  const type = issue.fields?.issuetype?.name ?? '';
  const labels = issue.fields?.labels ?? [];
  if (/incident/i.test(type) || labels.includes('incident')) return 'incident';
  if (/bug/i.test(type)) return 'bug';
  return 'task';
}

export const isDone = (issue) => issue.fields?.status?.statusCategory?.key === 'done';

/** Signals used to map a work item onto services in the systems map. */
export const serviceSignals = (issue) => ({
  labels: issue.fields?.labels ?? [],
  components: (issue.fields?.components ?? []).map((c) => c.name),
  repositories: [],
  serviceKeys: [],
});
