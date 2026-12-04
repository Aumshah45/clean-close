import React, { useState } from 'react';
import { call, CloseBanner, day, ErrorBox, IssueLink, Loading, RiskLozenge, RULE_LABEL, exceptionLabel, SeverityLozenge, useResolver, when } from '../shared/ui';

/* ---------- finance close task ---------- */

function CloseTaskView({ data }) {
  const { task, risk, close } = data;
  return (
    <>
      <CloseBanner close={close} />
      <div className="cc-spread">
        <h3 style={{ marginTop: 0 }}>{task.closeArea}</h3>
        <RiskLozenge state={risk?.state ?? 'ok'} />
      </div>
      {!risk?.reasons?.length ? (
        <p className="cc-muted">Nothing in engineering is affecting this close area right now.</p>
      ) : (
        <>
          <p>What engineering is doing to this number:</p>
          {risk.reasons.map((r) => (
            <div className="cc-card" key={r.key}>
              <div className="cc-spread">
                <span>
                  <IssueLink issueKey={r.key} /> {r.title}
                </span>
                <RiskLozenge state={r.state} />
              </div>
              <p className="cc-muted cc-small">
                {RULE_LABEL[r.rule]} · since {when(r.window?.from)}
                {r.window?.to ? ` · resolved ${when(r.window.to)}` : ' · ongoing'}
              </p>
              {r.impact ? (
                <p>
                  <b>Engineering says:</b> {r.impact}
                </p>
              ) : (
                <p className="cc-muted">Impact question sent to engineering; no answer yet.</p>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}

/* ---------- incident / bug: impact questions ---------- */

function ImpactForm({ questions, initial, onSaved }) {
  const [values, setValues] = useState(initial ?? {});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFailure(null);
    try {
      const result = await call('answerImpact', { answer: values });
      if (!result.ok) setErrors(result.errors);
      else onSaved(result.summary);
    } catch (err) {
      setFailure(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="cc-form">
        {questions.map((q) => (
          <React.Fragment key={q.id}>
            <label htmlFor={`q-${q.id}`}>
              {q.label}
              {q.required ? ' *' : ''}
            </label>
            {q.type === 'choice' ? (
              <select id={`q-${q.id}`} value={values[q.id] ?? ''} onChange={(e) => setValues({ ...values, [q.id]: e.target.value })}>
                <option value="">Choose…</option>
                {q.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : q.type === 'text' ? (
              <textarea id={`q-${q.id}`} rows={2} value={values[q.id] ?? ''} onChange={(e) => setValues({ ...values, [q.id]: e.target.value })} />
            ) : (
              <input
                id={`q-${q.id}`}
                type={q.type === 'date' ? 'date' : 'number'}
                min={q.type === 'number' ? 0 : undefined}
                value={values[q.id] ?? ''}
                onChange={(e) => setValues({ ...values, [q.id]: e.target.value })}
              />
            )}
            {errors[q.id] && <div className="cc-field-error">{errors[q.id]}</div>}
          </React.Fragment>
        ))}
      </div>
      {failure && <p className="cc-error">{failure}</p>}
      <button className="cc-btn primary" type="submit" disabled={saving}>
        {saving ? 'Sending…' : 'Send to finance'}
      </button>
    </form>
  );
}

function FindingView({ data, reload }) {
  const { finding, questions, impact, close } = data;
  const [editing, setEditing] = useState(!impact?.summary);
  return (
    <>
      <CloseBanner close={close} />
      <div className="cc-banner warning">
        <b>This affects the books.</b> {RULE_LABEL[finding.rule]} on {finding.serviceKeys.join(', ')}. Finance close areas affected:{' '}
        <b>{finding.closeAreas.join(', ')}</b>.
      </div>
      <h3>Impact questions from finance</h3>
      {impact?.summary && !editing ? (
        <div className="cc-card">
          <p>
            <b>Your answer:</b> {impact.summary}
          </p>
          <p className="cc-muted cc-small">Sent {when(impact.answeredAt)}. Finance sees this on their close tasks.</p>
          <button className="cc-btn" onClick={() => setEditing(true)}>
            Update answer
          </button>
        </div>
      ) : (
        <>
          <p className="cc-muted">Asked once, here, so finance doesn't have to chase you. Takes under a minute.</p>
          <ImpactForm
            questions={questions}
            initial={impact?.answer}
            onSaved={() => {
              setEditing(false);
              reload();
            }}
          />
        </>
      )}
      {data.evaluated && <ChangeChecks evaluated={data.evaluated} />}
    </>
  );
}

/* ---------- engineering change ---------- */

function ChangeChecks({ evaluated }) {
  return (
    <>
      <h3>Change controls</h3>
      {evaluated.exceptions.length === 0 ? (
        <div className="cc-banner success">No control exceptions on this change.</div>
      ) : (
        evaluated.exceptions.map((x) => (
          <div className="cc-card" key={x.rule}>
            <div className="cc-spread">
              <b>{exceptionLabel(x)}</b>
              <SeverityLozenge severity={x.severity} />
            </div>
            <p className="cc-muted">{x.message}</p>
          </div>
        ))
      )}
    </>
  );
}

function ChangeView({ data, setData }) {
  const { evaluated, change, freeze, services, isController, close } = data;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const needsController = evaluated.exceptions.some((x) => x.rule === 'FREEZE_WITHOUT_SIGNOFF') || (evaluated.needsSignoff && evaluated.duringClose);

  const signOff = async () => {
    setBusy(true);
    setFailure(null);
    try {
      setData(await call('signOff'));
    } catch (e) {
      setFailure(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <CloseBanner close={close} />
      <p>
        Touches <b>{services.join(', ')}</b>, a financially significant system.
        {evaluated.duringClose ? ` Shipped during the ${close.label} close.` : ''}
      </p>
      {freeze && <div className="cc-banner warning">{freeze.message}</div>}
      <ChangeChecks evaluated={evaluated} />
      {needsController &&
        (isController ? (
          <div className="cc-card">
            <p>
              <b>Controller sign-off.</b> You're a controller for the close. Signing off records your approval in the audit trail.
            </p>
            {failure && <p className="cc-error">{failure}</p>}
            <button className="cc-btn primary" onClick={signOff} disabled={busy}>
              {busy ? 'Signing off…' : 'Sign off this change'}
            </button>
          </div>
        ) : (
          <p className="cc-muted">Waiting for controller sign-off.</p>
        ))}

      <h3>Evidence</h3>
      <table className="cc-table">
        <tbody>
          <tr>
            <th>Pull requests</th>
            <td>
              {change.pullRequests.length
                ? change.pullRequests.map((p, i) => (
                    <div key={i}>
                      {p.title} · {p.status} · by {p.author ?? 'unknown'} · reviews:{' '}
                      {p.reviewers.length ? p.reviewers.map((r) => `${r.name} (${r.status})`).join(', ') : 'none'}
                    </div>
                  ))
                : 'None (committed directly)'}
            </td>
          </tr>
          <tr>
            <th>Approvals</th>
            <td>
              {change.approvals.length
                ? change.approvals.map((a, i) => (
                    <div key={i}>
                      {a.name ?? (a.role === 'controller' ? 'Controller' : a.verified === false ? 'Reviewer not linked to Atlassian' : a.userId)} · {a.source === 'clean-close' ? `signed off ${when(a.at)}` : 'approved PR'}
                    </div>
                  ))
                : 'None'}
            </td>
          </tr>
          <tr>
            <th>Tests</th>
            <td>{change.tests.length ? change.tests.map((t) => `${t.ref} passed ${when(t.at)}`).join('; ') : 'None recorded'}</td>
          </tr>
          <tr>
            <th>Deployments</th>
            <td>
              {change.deployments.length
                ? change.deployments.map((d, i) => (
                    <div key={i}>
                      {d.environment} · {when(d.at)}
                    </div>
                  ))
                : 'Not deployed'}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="cc-muted cc-small">From the Teamwork Graph and Clean Close sign-offs. Clean Close assembles evidence; it doesn't certify controls.</p>
    </>
  );
}

/* ---------- shell ---------- */

export default function App() {
  const { loading, data, error, reload, setData } = useResolver('getPanel');
  let body;
  if (loading && !data) body = <Loading what="Checking what this means for the close" />;
  else if (error) body = <ErrorBox error={error} onRetry={reload} />;
  else if (data.mode === 'not-configured') body = <p className="cc-muted">Clean Close isn't set up yet. A Jira admin can load the demo or map systems on the Clean Close setup page.</p>;
  else if (data.mode === 'close-task') body = <CloseTaskView data={data} />;
  else if (data.mode === 'finding') body = <FindingView data={data} reload={reload} />;
  else if (data.mode === 'change') body = <ChangeView data={data} setData={setData} />;
  else body = <p className="cc-muted">This work item doesn't touch a financially significant system, so it doesn't affect the close.</p>;
  return <main className="cc-surface">{body}</main>;
}
