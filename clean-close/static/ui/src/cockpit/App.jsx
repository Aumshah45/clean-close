import React, { useState } from 'react';
import { call, CloseBanner, ErrorBox, IssueLink, Loading, RiskLozenge, RULE_LABEL, exceptionLabel, SeverityLozenge, useResolver, when } from '../shared/ui';

function Stats({ counts, tasks }) {
  return (
    <div className="cc-stats">
      <div className="cc-stat">
        <b>
          {counts.atRisk}/{tasks.length}
        </b>
        <span className="cc-muted">close tasks affected</span>
      </div>
      <div className="cc-stat">
        <b>{counts.openQuestions}</b>
        <span className="cc-muted">impact questions unanswered</span>
      </div>
      <div className="cc-stat">
        <b>{counts.exceptions}</b>
        <span className="cc-muted">change-control exceptions</span>
      </div>
    </div>
  );
}

function Tasks({ tasks }) {
  if (!tasks.length) return <p className="cc-muted">No close tasks mapped for this period.</p>;
  return (
    <table className="cc-table">
      <thead>
        <tr>
          <th>Close task</th>
          <th>Status</th>
          <th>Why</th>
        </tr>
      </thead>
      <tbody>
        {tasks.map((t) => (
          <tr key={t.taskKey}>
            <td>
              <IssueLink issueKey={t.taskKey} /> {t.title}
            </td>
            <td>
              <RiskLozenge state={t.state} />
            </td>
            <td>
              {t.reasons.length
                ? t.reasons.map((r) => (
                    <div key={r.key}>
                      <IssueLink issueKey={r.key} /> {r.title}
                      {r.impact ? <span className="cc-muted"> · {r.impact}</span> : <span className="cc-muted"> · awaiting engineering's answer</span>}
                    </div>
                  ))
                : <span className="cc-muted">—</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Changes({ changes }) {
  if (!changes.length) return <p className="cc-muted">No changes to financially significant systems recorded for this close yet.</p>;
  return (
    <table className="cc-table">
      <thead>
        <tr>
          <th>Change</th>
          <th>Deployed</th>
          <th>Exceptions</th>
        </tr>
      </thead>
      <tbody>
        {changes.map((c) => (
          <tr key={c.ref}>
            <td>
              <IssueLink issueKey={c.ref} /> {c.title}
            </td>
            <td>{c.deployedAt ? when(c.deployedAt) : <span className="cc-muted">not yet</span>}</td>
            <td>
              {c.exceptions.length ? (
                c.exceptions.map((x) => (
                  <div key={x.rule} className="cc-row">
                    <SeverityLozenge severity={x.severity} /> {exceptionLabel(x)}
                  </div>
                ))
              ) : (
                <span className="cc-lozenge success">Clean</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const short = (hash) => `${hash.slice(0, 12)}…`;

function EvidencePacks() {
  const { loading, data, error, reload } = useResolver('getEvidencePacks');
  const [spaceId, setSpaceId] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [verified, setVerified] = useState({});

  if (loading && !data) return <Loading what="Loading evidence packs" />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const { confluence, packs } = data;
  const chosen = spaceId || data.spaceId || confluence.spaces[0]?.id || '';

  const generate = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await call('generateEvidencePack', { spaceId: confluence.available ? chosen : null });
      setNote(r.pageUrl ? { ok: true, text: 'Evidence pack published.', url: r.pageUrl } : { ok: true, text: 'Evidence pack saved in Clean Close.' });
      reload();
    } catch (e) {
      setNote({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const verify = async (id) => {
    setVerified((v) => ({ ...v, [id]: 'checking' }));
    try {
      const r = await call('verifyEvidencePack', { id });
      setVerified((v) => ({ ...v, [id]: r.ok ? 'ok' : 'mismatch' }));
    } catch (e) {
      setVerified((v) => ({ ...v, [id]: 'mismatch' }));
    }
  };

  return (
    <>
      <p className="cc-muted">
        Freeze this close's evidence into a hashed snapshot: the close memo and the ITGC change list, with every approval, test and deployment. Published as a
        Confluence page for the controller and auditors.
      </p>
      <div className="cc-row">
        {confluence.available ? (
          <label className="cc-row">
            <span className="cc-muted">Confluence space</span>
            <select className="cc-select" value={chosen} onChange={(e) => setSpaceId(e.target.value)}>
              {confluence.spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.key})
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="cc-muted cc-small">No Confluence on this site: the pack is saved in Clean Close only.</span>
        )}
        <button className="cc-btn primary" onClick={generate} disabled={busy || (confluence.available && !chosen)}>
          {busy ? 'Generating…' : 'Generate evidence pack'}
        </button>
      </div>
      {note && (
        <div className={`cc-banner ${note.ok ? 'success' : 'danger'}`}>
          {note.text}{' '}
          {note.url && (
            <a href={note.url} target="_blank" rel="noreferrer">
              Open the page
            </a>
          )}
        </div>
      )}
      {packs.length > 0 && (
        <table className="cc-table">
          <thead>
            <tr>
              <th>Generated</th>
              <th>Contents</th>
              <th>Snapshot SHA-256</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {packs.map((p) => (
              <tr key={p.id}>
                <td>
                  {when(p.createdAt)}
                  {p.pageUrl && (
                    <div>
                      <a href={p.pageUrl} target="_blank" rel="noreferrer">
                        Confluence page
                      </a>
                    </div>
                  )}
                </td>
                <td>
                  {p.totals
                    ? `${p.totals.changes} change(s): ${p.totals.clean} clean, ${p.totals.withExceptions} with exceptions · ${p.totals.closeTasksAtRisk}/${p.totals.closeTasks} close tasks affected`
                    : '—'}
                </td>
                <td>
                  <code title={p.hash}>{short(p.hash)}</code>
                </td>
                <td>
                  {verified[p.id] === 'ok' ? (
                    <span className="cc-lozenge success">Hash matches</span>
                  ) : verified[p.id] === 'mismatch' ? (
                    <span className="cc-lozenge danger">Hash mismatch</span>
                  ) : (
                    <button className="cc-btn" onClick={() => verify(p.id)} disabled={verified[p.id] === 'checking'}>
                      {verified[p.id] === 'checking' ? 'Checking…' : 'Verify'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export default function App() {
  const { loading, data, error, reload, setData } = useResolver('getCockpit');
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState(null);

  const refresh = async () => {
    setRefreshing(true);
    setNote(null);
    try {
      const r = await call('refreshChanges');
      setData(r.cockpit);
      setNote(`Checked ${r.checked} engineering work item(s) in the Teamwork Graph.`);
    } catch (e) {
      setNote(e.message);
    } finally {
      setRefreshing(false);
    }
  };

  if (loading && !data) return <main className="cc-page"><Loading what="Loading the close" /></main>;
  if (error) return <main className="cc-page"><ErrorBox error={error} onRetry={reload} /></main>;
  if (!data.seeded && !data.tasks.length) {
    return (
      <main className="cc-page">
        <h2>Clean Close</h2>
        <p>Clean Close isn't set up yet. A Jira admin can load the Kitepoint demo, or map financial systems, on the Clean Close setup page (Jira settings → Apps).</p>
      </main>
    );
  }

  return (
    <main className="cc-page">
      <div className="cc-spread">
        <h2>{data.close.label} close</h2>
        <div className="cc-row">
          {note && <span className="cc-muted cc-small">{note}</span>}
          <button className="cc-btn" onClick={refresh} disabled={refreshing}>
            {refreshing ? 'Reading the graph…' : 'Refresh from Teamwork Graph'}
          </button>
        </div>
      </div>
      <CloseBanner close={data.close} frozen={data.frozen} />
      <Stats counts={data.counts} tasks={data.tasks} />
      <h3>Close tasks</h3>
      <Tasks tasks={data.tasks} />
      <h3>Changes to financial systems</h3>
      <Changes changes={data.changes} />
      <h3>Evidence pack</h3>
      <EvidencePacks />
      <p className="cc-muted cc-small">
        Clean Close never reads ledger amounts and doesn't certify controls. It shows what engineering did to the systems behind your numbers, and the
        evidence for each change.
      </p>
    </main>
  );
}
