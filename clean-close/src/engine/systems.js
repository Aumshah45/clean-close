/**
 * Financial-systems map: which engineering services matter to the books, and
 * which close areas depend on each one.
 *
 * A service is identified by `serviceKey`. Engineering data points at
 * services in different ways (JSM "Affected services", Jira components or
 * labels, repository names), so each system also lists `aliases` that are
 * matched case-insensitively.
 */

const norm = (s) => String(s).trim().toLowerCase();

/**
 * Build a lookup structure from rows as stored in Forge SQL.
 * @param {Array<{serviceKey, name, financiallySignificant, ownerTeamId?, aliases?}>} systems
 * @param {Array<{serviceKey, closeArea, closeTaskTemplate?}>} dependencies
 */
export function buildSystemsMap(systems, dependencies = []) {
  const byKey = new Map();
  const byAlias = new Map();
  for (const s of systems) {
    if (!s.serviceKey) throw new Error('System without serviceKey');
    const system = { aliases: [], ...s, financiallySignificant: Boolean(s.financiallySignificant) };
    byKey.set(system.serviceKey, system);
    for (const alias of [system.serviceKey, system.name, ...system.aliases]) {
      if (alias) byAlias.set(norm(alias), system.serviceKey);
    }
  }
  const areas = new Map();
  for (const d of dependencies) {
    if (!byKey.has(d.serviceKey)) continue; // dependency on an unmapped service: ignore
    if (!areas.has(d.serviceKey)) areas.set(d.serviceKey, []);
    const list = areas.get(d.serviceKey);
    if (!list.includes(d.closeArea)) list.push(d.closeArea);
  }
  return { byKey, byAlias, areas };
}

export const getSystem = (map, serviceKey) => map.byKey.get(serviceKey) ?? null;

export const isFinanciallySignificant = (map, serviceKey) =>
  Boolean(map.byKey.get(serviceKey)?.financiallySignificant);

/** Close areas that depend on a service (empty when it isn't significant). */
export function closeAreasFor(map, serviceKey) {
  return isFinanciallySignificant(map, serviceKey) ? [...(map.areas.get(serviceKey) ?? [])] : [];
}

/**
 * Resolve the services a work item, change or deployment touches from
 * whatever signals it carries. Unknown names are ignored.
 * @param {{affectedServices?: string[], components?: string[], labels?: string[], repositories?: string[], serviceKeys?: string[]}} signals
 * @returns {string[]} distinct service keys
 */
export function resolveServices(map, signals = {}) {
  const found = new Set();
  const candidates = [
    ...(signals.serviceKeys ?? []),
    ...(signals.affectedServices ?? []),
    ...(signals.components ?? []),
    ...(signals.labels ?? []),
    ...(signals.repositories ?? []),
  ];
  for (const c of candidates) {
    const key = map.byAlias.get(norm(c));
    if (key) found.add(key);
  }
  return [...found];
}

/** The subset of service keys that are financially significant. */
export const significantOnly = (map, serviceKeys) => serviceKeys.filter((k) => isFinanciallySignificant(map, k));

/** Union of close areas affected by a set of services. */
export function closeAreasForAll(map, serviceKeys) {
  const out = [];
  for (const k of serviceKeys) for (const a of closeAreasFor(map, k)) if (!out.includes(a)) out.push(a);
  return out;
}
