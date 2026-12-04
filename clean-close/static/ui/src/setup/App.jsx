import React, { useState } from 'react';
import { call, day, ErrorBox, Loading, useResolver, when } from '../shared/ui';

export default function App() {
  const { loading, data, error, reload } = useResolver('getSetup');
  const [busy, setBusy] = useState(null);
  const [log, setLog] = useState([]);
  const [failure, setFailure] = useState(null);
  const [keys, setKeys] = useState(null);

  const act = async (name, label, payload) => {
    setBusy(label);
    setFailure(null);
    setLog([]);
    try {
      let r = await call(name, payload);
      let lines = r.log ?? ['Done.'];
      setLog(lines);
      // The seeder runs in phases so each call stays inside Forge's time limit.
      while (r.next) {
        setBusy(`Loading demo (${r.next})`);
        r = await call(name, { ...payload, phase: r.next });
        lines = [...lines, ...(r.log ?? [])];
        setLog(lines);
      }
      if (name === 'seedDemo') {
        // Jira indexes pushed dev data asynchronously, so give it a moment, then read the graph.
        setBusy('Reading changes from the Teamwork Graph');
        if (r.pendingGraph) await new Promise((ok) => setTimeout(ok, 8000));
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const read = await call('refreshDemoChanges');
          lines = [...lines, `Checked ${read.checked} of ${read.total} engineering work item(s) in the Teamwork Graph.`];
          setLog(lines);
          if (read.complete) break;
        }
      }
      reload();
    } catch (e) {
      setFailure(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) return <main className="cc-page"><Loading /></main>;
  if (error) return <main className="cc-page"><ErrorBox error={error} onRetry={reload} /></main>;
  const { settings, systems, dependencies, close, events } = data;
  const financeKey = keys?.financeKey ?? settings.financeProjectKey ?? 'FIN';
  const engineeringKey = keys?.engineeringKey ?? settings.engineeringProjectKeys[0] ?? 'BILL';
  const setKey = (field) => (e) => setKeys({ financeKey, engineeringKey, [field]: e.target.value.toUpperCase() });

  return (
    <main className="cc-page">
      <h2>Clean Close setup</h2>
      <p>Financial-systems map, close calendar and freeze rules.</p>

      <div className="cc-card">
        <h3 style={{ marginTop: 0 }}>Demo data</h3>
        <p>
          Loads <b>Kitepoint Analytics</b>, a fictional SaaS company: its systems map, a finance close project with this month's close tasks, the
          billing team's engineering project, a billing incident, and an evaluation of the engineering changes from the Teamwork Graph. Projects that
          don't exist are created. If the engineering project has no dev tools connected, Clean Close adds sample pull requests, builds and
          deployments. Safe to run again.
        </p>
        <div className="cc-row">
          <label className="cc-field">
            Finance project key
            <input value={financeKey} onChange={setKey('financeKey')} maxLength={10} disabled={!!busy} />
          </label>
          <label className="cc-field">
            Engineering project key
            <input value={engineeringKey} onChange={setKey('engineeringKey')} maxLength={10} disabled={!!busy} />
          </label>
        </div>
        {settings.seededAt && <p className="cc-muted">Last loaded {when(settings.seededAt)}.</p>}
        <div className="cc-row">
          <button className="cc-btn primary" disabled={!!busy} onClick={() => act('seedDemo', 'Loading demo', { financeKey, engineeringKey })}>
            {busy && busy !== 'Resetting' ? `${busy}…` : settings.seededAt ? 'Reload demo data' : 'Load demo data'}
          </button>
          <button className="cc-btn" disabled={!!busy} onClick={() => act('resetDemo', 'Resetting')}>
            {busy === 'Resetting' ? 'Resetting…' : 'Clear Clean Close data'}
          </button>
        </div>
        {busy?.startsWith('Loading demo') && <p className="cc-muted cc-small">This takes about 30 seconds on a fresh site.</p>}
        <p className="cc-muted cc-small">Clearing removes Clean Close's own records only. Jira projects and work items are left alone.</p>
        {failure && <p className="cc-error">{failure}</p>}
        {log.length > 0 && (
          <ul>
            {log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
      </div>

      <h3>Close calendar</h3>
      <p>
        Close runs from {settings.calendar.preCloseDays} working day(s) before month end to WD{settings.calendar.postCloseDays}. Current focus:{' '}
        <b>
          {close.periodId} ({day(close.start)} – {day(close.end)})
        </b>
        {close.running ? `, running now (${close.wdLabel ?? 'weekend'})` : ''}.
      </p>
      <p className="cc-muted">
        Finance close project: {settings.financeProjectKey ?? '—'} · Engineering projects: {settings.engineeringProjectKeys.join(', ') || '—'} · Controllers:{' '}
        {settings.policy.controllerIds.length}
      </p>

      <h3>Financial-systems map</h3>
      {systems.length === 0 ? (
        <p className="cc-muted">No systems mapped yet.</p>
      ) : (
        <table className="cc-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>Financially significant</th>
              <th>Close areas that depend on it</th>
              <th>Known as</th>
            </tr>
          </thead>
          <tbody>
            {systems.map((s) => (
              <tr key={s.serviceKey}>
                <td>{s.name}</td>
                <td>{s.financiallySignificant ? <span className="cc-lozenge warning">Yes</span> : <span className="cc-lozenge">No</span>}</td>
                <td>
                  {dependencies
                    .filter((d) => d.serviceKey === s.serviceKey)
                    .map((d) => d.closeArea)
                    .join(', ') || '—'}
                </td>
                <td className="cc-muted">{s.aliases.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>Audit trail (latest)</h3>
      {events.length === 0 ? (
        <p className="cc-muted">No events yet.</p>
      ) : (
        <table className="cc-table">
          <tbody>
            {events.map((e) => (
              <tr key={e.hash}>
                <td className="cc-small">{when(e.occurredAt)}</td>
                <td>{e.kind.replace(/_/g, ' ')}</td>
                <td>{e.subjectRef ?? ''}</td>
                <td className="cc-muted cc-small" title={e.hash}>
                  {e.hash.slice(0, 12)}…
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
