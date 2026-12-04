/**
 * Close calendar: accounting periods, working days and the close window.
 *
 * All dates are handled in UTC as 'YYYY-MM-DD' strings so results don't
 * depend on the server's timezone. Pure functions, no I/O.
 *
 * Vocabulary
 * - Period: an accounting month, id 'YYYY-MM'.
 * - WD1: the first working day after month end. Finance counts close days
 *   from here ("we close on WD5").
 * - Close window: from `preCloseDays` working days before month end (counting
 *   the last working day of the month) through WD`postCloseDays`, inclusive.
 *   Changes to financially significant systems inside it need sign-off.
 */

export const DEFAULT_CALENDAR = Object.freeze({
  preCloseDays: 2, // working days before month end that are already "in close"
  postCloseDays: 5, // close finishes at the end of WD5
  holidays: [], // 'YYYY-MM-DD' strings that aren't working days
});

const DAY_MS = 24 * 60 * 60 * 1000;

/** Parse 'YYYY-MM-DD' (or a full ISO timestamp) to a UTC midnight Date. */
export function toDay(value) {
  const iso = typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`Not a date: ${value}`);
  return new Date(`${iso}T00:00:00.000Z`);
}

/** Format a Date as 'YYYY-MM-DD' (UTC). */
export const fmt = (date) => date.toISOString().slice(0, 10);

const addDays = (date, n) => new Date(date.getTime() + n * DAY_MS);

/** True for Monday to Friday that aren't listed holidays. */
export function isWorkingDay(day, holidays = []) {
  const d = toDay(day);
  const dow = d.getUTCDay();
  return dow !== 0 && dow !== 6 && !holidays.includes(fmt(d));
}

/** Step `n` working days from `day` (n may be negative). */
export function addWorkingDays(day, n, holidays = []) {
  let d = toDay(day);
  const step = n >= 0 ? 1 : -1;
  let remaining = Math.abs(n);
  while (remaining > 0) {
    d = addDays(d, step);
    if (isWorkingDay(d, holidays)) remaining -= 1;
  }
  return fmt(d);
}

/** Validate and split a period id such as '2026-11'. */
export function parsePeriod(periodId) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(periodId);
  if (!m) throw new Error(`Not a period id: ${periodId}`);
  return { year: Number(m[1]), month: Number(m[2]) };
}

/** Last calendar day of the period. */
export function monthEnd(periodId) {
  const { year, month } = parsePeriod(periodId);
  return fmt(new Date(Date.UTC(year, month, 0)));
}

/** Period id containing a date. */
export function periodOf(day) {
  return fmt(toDay(day)).slice(0, 7);
}

/** The period before `periodId`. */
export function previousPeriod(periodId) {
  const { year, month } = parsePeriod(periodId);
  return fmt(new Date(Date.UTC(year, month - 2, 1))).slice(0, 7);
}

/** Last working day on or before a date. */
function lastWorkingDayOnOrBefore(day, holidays) {
  let d = toDay(day);
  while (!isWorkingDay(d, holidays)) d = addDays(d, -1);
  return fmt(d);
}

/**
 * The close window for a period: { periodId, start, end, wd1 }.
 * `start` and `end` are inclusive days.
 */
export function closeWindow(periodId, config = DEFAULT_CALENDAR) {
  const { preCloseDays, postCloseDays, holidays } = { ...DEFAULT_CALENDAR, ...config };
  const end0 = monthEnd(periodId);
  const lastWd = lastWorkingDayOnOrBefore(end0, holidays);
  const start = preCloseDays > 0 ? addWorkingDays(lastWd, -(preCloseDays - 1), holidays) : addWorkingDays(end0, 1, holidays);
  const wd1 = addWorkingDays(end0, 1, holidays);
  const end = addWorkingDays(wd1, postCloseDays - 1, holidays);
  return { periodId, start, end, wd1 };
}

/** True when a day or timestamp falls inside the window (inclusive). */
export function inWindow(when, window) {
  const d = fmt(toDay(when));
  return d >= window.start && d <= window.end;
}

/**
 * Which close (if any) is running on a given day. A day can only belong to
 * one close: the pre-close days of period P come before WD1 of P.
 */
export function activeClose(day, config = DEFAULT_CALENDAR) {
  const p = periodOf(day);
  for (const candidate of [p, previousPeriod(p)]) {
    const w = closeWindow(candidate, config);
    if (inWindow(day, w)) return w;
  }
  return null;
}

/**
 * Close working-day label for a date inside a window: 'WD-1', 'WD0' (last
 * working day of the month), 'WD1'... Returns null outside the window or on
 * a non-working day.
 */
export function workingDayLabel(day, window, holidays = []) {
  if (!inWindow(day, window) || !isWorkingDay(day, holidays)) return null;
  const d = fmt(toDay(day));
  if (d >= window.wd1) {
    let n = 1;
    let cur = window.wd1;
    while (cur < d) {
      cur = addWorkingDays(cur, 1, holidays);
      n += 1;
    }
    return `WD${n}`;
  }
  let n = 0;
  let cur = addWorkingDays(window.wd1, -1, holidays);
  while (cur > d) {
    cur = addWorkingDays(cur, -1, holidays);
    n -= 1;
  }
  return `WD${n}`;
}
