import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seriesDates, expand, findOccurrence, describeRepeat, buildOccurrence, lastDay } from '../calendar/recurrence.js';

const base = {
  id: 'senate', title: 'Senate meeting', category: 'senate-full', campus: 'west-lafayette',
  location: 'STEW 214', startTime: '19:00', endTime: '21:00'
};

test('one-time event', () => {
  assert.deepEqual(seriesDates({ ...base, date: '2026-12-02' }), ['2026-12-02']);
});

test('weekly with a skipped date, end date included', () => {
  const ev = { ...base, date: '2026-11-04', repeat: { every: 'week', until: '2026-12-02' }, skip: ['2026-11-25'] };
  assert.deepEqual(seriesDates(ev), ['2026-11-04', '2026-11-11', '2026-11-18', '2026-12-02']);
});

test('every two weeks on two days', () => {
  const ev = { ...base, date: '2026-11-02', repeat: { every: 'week', interval: 2, days: ['MO', 'WE'], until: '2026-11-30' } };
  assert.deepEqual(seriesDates(ev), ['2026-11-02', '2026-11-04', '2026-11-16', '2026-11-18', '2026-11-30']);
});

test('weekly days before the start date are ignored', () => {
  const ev = { ...base, date: '2026-11-04', repeat: { every: 'week', days: ['MO', 'WE'], until: '2026-11-10' } };
  assert.deepEqual(seriesDates(ev), ['2026-11-04', '2026-11-09']);
});

test('monthly on the first Tuesday', () => {
  const ev = { ...base, date: '2026-09-01', repeat: { every: 'month', until: '2027-01-31' } };
  assert.deepEqual(seriesDates(ev), ['2026-09-01', '2026-10-06', '2026-11-03', '2026-12-01', '2027-01-05']);
  assert.equal(describeRepeat(ev), 'Repeats monthly on the first Tuesday through Jan 31, 2027');
});

test('monthly on the last Friday and on day 31', () => {
  const last = { ...base, date: '2026-10-30', repeat: { every: 'month', on: 'last-weekday', until: '2027-01-31' } };
  assert.deepEqual(seriesDates(last), ['2026-10-30', '2026-11-27', '2026-12-25', '2027-01-29']);
  const day = { ...base, date: '2026-10-31', repeat: { every: 'month', on: 'day', until: '2027-03-31' } };
  assert.deepEqual(seriesDates(day), ['2026-10-31', '2026-12-31', '2027-01-31', '2027-03-31']);
});

test('a change can move one date and override fields', () => {
  const ev = {
    ...base, date: '2026-11-04', repeat: { every: 'week', until: '2026-11-18' },
    changes: { '2026-11-11': { date: '2026-11-12', location: 'PMU 118', cancelled: false } }
  };
  const occ = expand([ev], '2026-11-01', '2026-11-30');
  assert.deepEqual(occ.map(o => o.date), ['2026-11-04', '2026-11-12', '2026-11-18']);
  assert.equal(occ[1].location, 'PMU 118');
  assert.equal(occ[1].key, 'senate@2026-11-11');
  assert.equal(findOccurrence([ev], 'senate@2026-11-11').date, '2026-11-12');
  assert.equal(findOccurrence([ev], 'senate@2026-11-12'), null);
});

test('expand finds events overlapping the range, including multi-day ones', () => {
  const allDay = { ...base, id: 'trip', allDay: true, date: '2026-11-30', endDate: '2026-12-02', startTime: undefined, endTime: undefined };
  const overnight = { ...base, id: 'late', date: '2026-12-04', startTime: '22:00', endTime: '01:00', endDate: '2026-12-05' };
  const occ = expand([allDay, overnight], '2026-12-02', '2026-12-05');
  assert.deepEqual(occ.map(o => o.eventId), ['trip', 'late']);
  assert.equal(lastDay(occ[0]), '2026-12-02');
  assert.equal(lastDay(occ[1]), '2026-12-05');
  const midnight = buildOccurrence({ ...base, id: 'm', date: '2026-12-04', startTime: '22:00', endTime: '00:00', endDate: '2026-12-05' }, '2026-12-04');
  assert.equal(lastDay(midnight), '2026-12-04');
});

test('repeat descriptions', () => {
  assert.equal(describeRepeat({ ...base, date: '2026-11-04', repeat: { every: 'week', until: '2026-12-09' } }),
    'Repeats weekly on Wednesdays through Dec 9');
  assert.equal(describeRepeat({ ...base, date: '2026-11-02', repeat: { every: 'week', interval: 2, days: ['MO', 'WE'], until: '2026-12-09' } }),
    'Repeats every 2 weeks on Mondays and Wednesdays through Dec 9');
});
