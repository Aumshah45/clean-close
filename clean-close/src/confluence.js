/**
 * Confluence, for publishing evidence packs. Calls run as the signed-in user,
 * so pages land only in spaces they can create pages in, under their name.
 * Sites without Confluence still get the pack, saved in Clean Close.
 */
import api, { route } from '@forge/api';
import { isAuthError } from './jira.js';

async function call(r, init) {
  const res = await api.asUser().requestConfluence(r, init);
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = body?.errors?.map((e) => e.title ?? e.detail).join('; ') || body?.message || res.statusText;
    const err = new Error(`Confluence ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

/** Spaces the user can see, or { available: false } on a site without Confluence. */
export async function listSpaces() {
  try {
    const body = await call(route`/wiki/api/v2/spaces?type=global&status=current&limit=100&sort=name`);
    return { available: true, spaces: (body.results ?? []).map((s) => ({ id: String(s.id), key: s.key, name: s.name })) };
  } catch (e) {
    if (isAuthError(e)) throw e;
    console.warn('Confluence unavailable', e.message);
    return { available: false, spaces: [], reason: e.message };
  }
}

/** Create a page and return its id and URL. */
export async function createPage(spaceId, title, storage) {
  const body = await call(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ spaceId, status: 'current', title, body: { representation: 'storage', value: storage } }),
  });
  const base = body._links?.base ?? '';
  return { pageId: String(body.id), url: body._links?.webui ? `${base}${body._links.webui}` : null };
}
