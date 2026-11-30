import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  editOneDate, editAllDates, editFutureDates, changedFields, occurrenceValues, deleteDates,
  cancelDates, shiftSeries, makeId
} from '../calendar/series.js';
import { seriesDates, buildOccurrence, expand } from '../calendar/recurrence.js';
import { validateEvent } from '../calendar/validate.js';
import { serializeData } from '../calendar/serialize.js';

const series = {
  id: 'senate', title: 'Senate meeting', category: 'senate-full', campus: 'west-lafayette',
  location: 'STEW 214', date: '2026-11-04', startTime: '19:00', endTime: '21:00',
  repeat: { every: 'week', until: '2026-12-09' }
};

function edit(ev, originalDate, patch) {
  const occ = buildOccurrence(ev, originalDate);
  const before = occurrenceValues(occ);
  const after = { ...before, ...patch };
  return { occ, after, fields: changedFields(before, after) };
}

test('just this date stores only what changed', () => {
  const { after, fields } = edit(series, '2026-11-18', { location: 'PMU 118' });
  assert.deepEqual(fields, ['location']);
  const next = editOneDate(series, '2026-11-18', after, fields);
  assert.deepEqual(next.changes, { '2026-11-18': { location: 'PMU 118' } });
  // Changing it back removes the change
  const back = edit(next, '2026-11-18', { location: 'STEW 214' });
  assert.equal(editOneDate(next, '2026-11-18', back.after, back.fields).changes, undefined);
});

test('moving one date', () => {
  const { after, fields } = edit(series, '2026-11-18', { date: '2026-11-19' });
  const next = editOneDate(series, '2026-11-18', after, fields);
  assert.deepEqual(next.changes, { '2026-11-18': { date: '2026-11-19' } });
  assert.ok(expand([next], '2026-11-19', '2026-11-19').length === 1);
});

test('all dates changes the series and keeps other dates’ changes', () => {
  const withChange = editOneDate(series, '2026-11-25', { ...edit(series, '2026-11-25', { location: 'PMU' }).after }, ['location']);
  const { occ, after, fields } = edit(withChange, '2026-11-18', { startTime: '18:30', location: 'LWSN 1142' });
  const next = editAllDates(withChange, '2026-11-18', occ.date, after, fields);
  assert.equal(next.startTime, '18:30');
  assert.equal(next.location, 'LWSN 1142');
  assert.deepEqual(next.changes, { '2026-11-25': { location: 'PMU' } });
});

test('all dates can move the weekday, carrying changes along', () => {
  const withChange = { ...series, changes: { '2026-11-25': { cancelled: true } } };
  const { occ, after, fields } = edit(withChange, '2026-11-18', { date: '2026-11-19' });
  const next = editAllDates(withChange, '2026-11-18', occ.date, after, fields);
  assert.equal(next.date, '2026-11-05');
  assert.equal(next.repeat.until, '2026-12-10');
  assert.deepEqual(Object.keys(next.changes), ['2026-11-26']);
  assert.equal(seriesDates(next).length, 6);
});

test('this and future splits the series', () => {
  const withChanges = { ...series, skip: ['2026-11-25'], changes: { '2026-11-11': { note: 'early' }, '2026-12-02': { note: 'late' } } };
  const { occ, after, fields } = edit(withChanges, '2026-11-18', { location: 'PMU 118' });
  const [before, later] = editFutureDates(withChanges, '2026-11-18', occ.date, after, fields, 'senate-2');
  assert.equal(before.repeat.until, '2026-11-17');
  assert.deepEqual(seriesDates(before), ['2026-11-04', '2026-11-11']);
  assert.deepEqual(Object.keys(before.changes), ['2026-11-11']);
  assert.equal(before.skip, undefined);
  assert.equal(later.id, 'senate-2');
  assert.equal(later.location, 'PMU 118');
  assert.deepEqual(seriesDates(later), ['2026-11-18', '2026-12-02', '2026-12-09']);
  assert.deepEqual(Object.keys(later.changes), ['2026-12-02']);
  assert.deepEqual(validateEvent(before).errors, []);
  assert.deepEqual(validateEvent(later).errors, []);
});

test('this and future on the first date changes everything', () => {
  const { occ, after, fields } = edit(series, '2026-11-04', { title: 'Renamed' });
  const [before, later] = editFutureDates(series, '2026-11-04', occ.date, after, fields, 'x');
  assert.equal(before, null);
  assert.equal(later.id, 'senate');
  assert.equal(later.title, 'Renamed');
});

test('cancelling and deleting', () => {
  const [, one] = cancelDates(series, '2026-11-18', 'this', true, 'No quorum');
  assert.deepEqual(one.changes, { '2026-11-18': { cancelled: true, note: 'No quorum' } });
  const [, restored] = cancelDates(one, '2026-11-18', 'this', false, '');
  assert.equal(restored.changes, undefined);
  const [, all] = cancelDates(one, '2026-11-18', 'all', true, 'Semester over');
  assert.equal(all.cancelled, true);
  assert.equal(all.changes, undefined);

  assert.deepEqual(deleteDates(series, '2026-11-18', 'this').skip, ['2026-11-18']);
  assert.equal(deleteDates(series, '2026-11-18', 'future').repeat.until, '2026-11-17');
  assert.equal(deleteDates(series, '2026-11-04', 'future'), null);
  assert.equal(deleteDates(series, '2026-11-18', 'all'), null);
});

test('shifting weekly days', () => {
  const ev = { ...series, repeat: { every: 'week', days: ['MO', 'SA'], until: '2026-12-09' } };
  assert.deepEqual(shiftSeries(ev, 2).repeat.days, ['WE', 'MO']);
});

test('IDs and the saved file', () => {
  assert.equal(makeId('Student Senate: Town Hall!', '2026-12-02', new Set()), 'student-senate-town-hall-2026-12-02');
  assert.equal(makeId('A', '2026-12-02', new Set(['a-2026-12-02'])), 'a-2026-12-02-2');
  const text = serializeData({ events: [{ ...series, online: '', links: [], cancelled: false, repeat: { every: 'week', interval: 1, until: '2026-12-09' } }] });
  const saved = JSON.parse(text).events[0];
  assert.deepEqual(Object.keys(saved), ['id', 'title', 'category', 'campus', 'location', 'date', 'startTime', 'endTime', 'repeat']);
  assert.deepEqual(saved.repeat, { every: 'week', until: '2026-12-09' });
});
