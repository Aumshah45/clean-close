import React, { useCallback, useEffect, useState } from 'react';
import { invoke, router } from '@forge/bridge';

/** Call a resolver; resolvers return { error } instead of throwing. */
export async function call(name, payload) {
  const result = await invoke(name, payload);
  if (result && result.error) throw new Error(result.error);
  return result;
}

/** Load data from a resolver, with reload. */
export function useResolver(name, payload) {
  const [state, setState] = useState({ loading: true });
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    call(name, payload)
      .then((data) => setState({ data }))
      .catch((error) => setState({ error: error.message }));
  }, [name]);
  useEffect(load, [load]);
  return { ...state, reload: load, setData: (data) => setState({ data }) };
}

const TONE = {
  ok: 'success', watch: 'info', at_risk: 'warning', possible_misstatement: 'danger',
  high: 'danger', medium: 'warning', low: 'default', info: 'info',
};
const STATE_LABEL = { ok: 'On track', watch: 'Watch', at_risk: 'At risk', possible_misstatement: 'Possible misstatement' };

export const Lozenge = ({ tone, children }) => <span className={`cc-lozenge ${tone ?? ''}`}>{children}</span>;
export const RiskLozenge = ({ state }) => <Lozenge tone={TONE[state]}>{STATE_LABEL[state] ?? state}</Lozenge>;
/** Display name for an exception; a low-severity late approval reads as retrospective. */
export const exceptionLabel = (x) =>
  x.rule === 'DEPLOYED_BEFORE_APPROVAL' && x.severity === 'low' ? 'Retrospective controller approval' : RULE_LABEL[x.rule] ?? x.rule;

export const SeverityLozenge = ({ severity }) => <Lozenge tone={TONE[severity]}>{severity}</Lozenge>;

export const RULE_LABEL = {
  INCIDENT_ON_MAPPED_SERVICE: 'Incident on a financial system',
  BUG_ON_FINANCIAL_DATA: 'Bug touching financial data',
  UNAPPROVED_CHANGE: 'No approval on record',
  SELF_APPROVAL: 'Author approved own change',
  DEPLOYER_IS_APPROVER: 'Deployer approved own deployment',
  NO_TEST_EVIDENCE: 'No test evidence',
  DEPLOYED_BEFORE_APPROVAL: 'Deployed before approval',
  APPROVER_UNVERIFIED: 'Approver not linked to Atlassian',
  FREEZE_WITHOUT_SIGNOFF: 'Close freeze: no controller sign-off',
  EMERGENCY_RETRO_PENDING: 'Emergency change: retro approval due',
  EMERGENCY_RETRO_OVERDUE: 'Emergency change: retro approval overdue',
};

/** Link to a Jira work item that opens in the host page. */
export function IssueLink({ issueKey, children }) {
  return (
    <a href={`/browse/${issueKey}`} onClick={(e) => { e.preventDefault(); router.navigate(`/browse/${issueKey}`); }}>
      {children ?? issueKey}
    </a>
  );
}

export const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const day = (iso) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—');

export function Loading({ what = 'Loading' }) {
  return <p className="cc-muted">{what}…</p>;
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="cc-banner danger">
      <p><b>Something went wrong.</b> {error}</p>
      {onRetry && <button className="cc-btn" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function CloseBanner({ close, frozen }) {
  if (!close) return null;
  if (!close.running) {
    return <div className="cc-banner info">No close is running. Showing the {close.label} close ({day(close.start)} – {day(close.end)}).</div>;
  }
  return (
    <div className="cc-banner warning">
      <b>{close.label} close in progress · {close.wdLabel ?? 'weekend'}</b> ({day(close.start)} – {day(close.end)}).
      {frozen?.length ? ` Change freeze on ${frozen.join(', ')}: production changes need controller sign-off.` : ''}
    </div>
  );
}
