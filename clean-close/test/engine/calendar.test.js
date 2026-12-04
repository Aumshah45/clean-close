import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeClose,
  addWorkingDays,
  closeWindow,
  inWindow,
  isWorkingDay,
  monthEnd,
  periodOf,
  previousPeriod,
  workingDayLabel,
} from '../../src/engine/calendar.js';

test('working days skip weekends and holidays', () => {
  assert.equal(isWorkingDay('2026-12-04'), true); // Friday
  assert.equal(isWorkingDay('2026-12-05'), false); // Saturday
  assert.equal(isWorkingDay('2026-12-25', ['2026-12-25']), false);
  assert.equal(addWorkingDays('2026-12-04', 1), '2026-12-07'); // Fri -> Mon
  assert.equal(addWorkingDays('2026-12-07', -1), '2026-12-04');
  assert.equal(addWorkingDays('2026-12-24', 1, ['2026-12-25']), '2026-12-28');
});

test('period helpers', () => {
  assert.equal(monthEnd('2026-11'), '2026-11-30');
  assert.equal(monthEnd('2028-02'), '2028-02-29'); // leap year
  assert.equal(periodOf('2026-12-04T15:08:27Z'), '2026-12');
  assert.equal(previousPeriod('2027-01'), '2026-12');
  assert.throws(() => monthEnd('2026-13'));
});

test('November 2026 close: WD-1 Fri 27 Nov to WD5 Mon 7 Dec', () => {
  // Month ends Monday 30 Nov. Two pre-close working days: Fri 27, Mon 30.
  const w = closeWindow('2026-11');
  assert.deepEqual(w, { periodId: '2026-11', start: '2026-11-27', end: '2026-12-07', wd1: '2026-12-01' });
});

test('month ending on a weekend counts back to the last working day', () => {
  // January 2027 ends Sunday 31 Jan; last working day is Fri 29 Jan.
  const w = closeWindow('2027-01');
  assert.equal(w.start, '2027-01-28');
  assert.equal(w.wd1, '2027-02-01');
  assert.equal(w.end, '2027-02-05');
});

test('holidays push the close out', () => {
  const w = closeWindow('2026-12', { holidays: ['2027-01-01'] });
  assert.equal(w.wd1, '2027-01-04');
});

test('inWindow is inclusive and accepts timestamps', () => {
  const w = closeWindow('2026-11');
  assert.equal(inWindow('2026-11-27T00:00:01Z', w), true);
  assert.equal(inWindow('2026-12-07T23:59:59Z', w), true);
  assert.equal(inWindow('2026-12-08', w), false);
  assert.equal(inWindow('2026-11-26', w), false);
});

test('activeClose finds the running close across the month boundary', () => {
  assert.equal(activeClose('2026-12-04').periodId, '2026-11');
  assert.equal(activeClose('2026-11-27').periodId, '2026-11');
  assert.equal(activeClose('2026-12-15'), null);
  assert.equal(activeClose('2026-12-30').periodId, '2026-12'); // pre-close of December
});

test('working-day labels', () => {
  const w = closeWindow('2026-11');
  assert.equal(workingDayLabel('2026-11-27', w), 'WD-1');
  assert.equal(workingDayLabel('2026-11-30', w), 'WD0');
  assert.equal(workingDayLabel('2026-12-01', w), 'WD1');
  assert.equal(workingDayLabel('2026-12-04', w), 'WD4');
  assert.equal(workingDayLabel('2026-12-07', w), 'WD5');
  assert.equal(workingDayLabel('2026-12-05', w), null); // Saturday
  assert.equal(workingDayLabel('2026-12-08', w), null);
});
