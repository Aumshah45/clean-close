/**
 * Impact questions: the short, structured questions Clean Close asks
 * engineering when a rule fires, so finance gets facts instead of chat pings.
 * Answers are validated here and summarised into one line for the close task.
 */

export const QUESTION_SETS = Object.freeze({
  incident: [
    { id: 'records', label: 'How many records are affected?', type: 'number', required: true },
    {
      id: 'recordType',
      label: 'What kind of records?',
      type: 'choice',
      options: ['invoices', 'accounts', 'transactions', 'usage events', 'other'],
      required: true,
    },
    { id: 'from', label: 'Affected from (date)', type: 'date', required: true },
    { id: 'to', label: 'Affected to (date, blank if ongoing)', type: 'date', required: false },
    {
      id: 'correction',
      label: 'Is a correction planned?',
      type: 'choice',
      options: ['re-run planned', 'manual fix planned', 'no correction needed', 'not yet known'],
      required: true,
    },
    { id: 'notes', label: 'Anything finance should know?', type: 'text', required: false },
  ],
  bug: [
    { id: 'records', label: 'How many records were calculated wrongly?', type: 'number', required: true },
    {
      id: 'recordType',
      label: 'What kind of records?',
      type: 'choice',
      options: ['invoices', 'accounts', 'transactions', 'usage events', 'other'],
      required: true,
    },
    { id: 'from', label: 'Wrong since (date)', type: 'date', required: true },
    { id: 'to', label: 'Fixed on (date, blank if not yet fixed)', type: 'date', required: false },
    {
      id: 'direction',
      label: 'Were amounts over- or under-stated?',
      type: 'choice',
      options: ['overstated', 'understated', 'both', 'not yet known'],
      required: true,
    },
    {
      id: 'correction',
      label: 'Is a correction planned?',
      type: 'choice',
      options: ['re-run planned', 'manual fix planned', 'no correction needed', 'not yet known'],
      required: true,
    },
    { id: 'notes', label: 'Anything finance should know?', type: 'text', required: false },
  ],
});

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Questions for a finding kind ('incident' | 'bug'). */
export function questionsFor(kind) {
  const set = QUESTION_SETS[kind];
  if (!set) throw new Error(`No impact questions for ${kind}`);
  return set;
}

/**
 * Validate an answer object against the question set.
 * @returns {{ ok: boolean, errors: Record<string, string>, value: object }}
 */
export function validateAnswer(kind, answer = {}) {
  const errors = {};
  const value = {};
  for (const q of questionsFor(kind)) {
    const raw = answer[q.id];
    const empty = raw === undefined || raw === null || raw === '';
    if (empty) {
      if (q.required) errors[q.id] = 'Required';
      continue;
    }
    if (q.type === 'number') {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0) errors[q.id] = 'Enter a whole number, 0 or more';
      else value[q.id] = n;
    } else if (q.type === 'date') {
      if (!isDate(String(raw))) errors[q.id] = 'Use YYYY-MM-DD';
      else value[q.id] = String(raw);
    } else if (q.type === 'choice') {
      if (!q.options.includes(raw)) errors[q.id] = `Choose one of: ${q.options.join(', ')}`;
      else value[q.id] = raw;
    } else {
      value[q.id] = String(raw).slice(0, 2000);
    }
  }
  if (value.from && value.to && value.to < value.from) errors.to = 'Must be on or after the start date';
  return { ok: Object.keys(errors).length === 0, errors, value };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

/** "214 invoices, Nov 28–30, re-run planned" style summary of a valid answer. */
export function summarizeAnswer(value) {
  const parts = [`${value.records.toLocaleString('en-US')} ${value.recordType}`];
  if (value.from) {
    if (!value.to) parts.push(`since ${short(value.from)} (ongoing)`);
    else if (value.from === value.to) parts.push(short(value.from));
    else if (value.from.slice(0, 7) === value.to.slice(0, 7)) parts.push(`${short(value.from)}–${Number(value.to.slice(8, 10))}`);
    else parts.push(`${short(value.from)} – ${short(value.to)}`);
  }
  if (value.direction && value.direction !== 'not yet known') parts.push(value.direction);
  parts.push(value.correction);
  return parts.join(', ');
}
