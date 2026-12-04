import { createHash } from 'node:crypto';

/**
 * Hash-chained audit trail. Each event's hash covers its content and the
 * previous event's hash, so editing, reordering or deleting any event breaks
 * every hash after it. Evidence packs record the head hash at generation time.
 */

/** JSON with object keys sorted recursively, so equal data hashes equally. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** Hash of one event given the previous hash (null for the first event). */
export function hashEvent(prevHash, { occurredAt, kind, subjectRef, payload }) {
  return sha256(canonicalJson({ prevHash: prevHash ?? null, occurredAt, kind, subjectRef: subjectRef ?? null, payload: payload ?? null }));
}

/** Return the event with `prevHash` and `hash` filled in. */
export function chainEvent(prevHash, event) {
  return { ...event, prevHash: prevHash ?? null, hash: hashEvent(prevHash, event) };
}

/**
 * Verify events in order.
 * @returns {{ ok: true, head: string|null } | { ok: false, brokenAt: number, reason: string }}
 */
export function verifyChain(events) {
  let prev = null;
  for (let i = 0; i < events.length; i += 1) {
    const e = events[i];
    if ((e.prevHash ?? null) !== prev) return { ok: false, brokenAt: i, reason: 'prevHash does not match previous event' };
    if (hashEvent(prev, e) !== e.hash) return { ok: false, brokenAt: i, reason: 'content does not match hash' };
    prev = e.hash;
  }
  return { ok: true, head: prev };
}
