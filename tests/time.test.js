import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, addMonths, weekday, isValidDate, isValidTime, easternToUtc, nowEastern,
  formatTime, formatTimeRange, formatTimeRangeSpoken, formatDateShort, formatDateLong, startOfWeek
} from '../calendar/time.js';

test('date checks', () => {
  assert.ok(isValidDate('2026-12-01'));
  assert.ok(isValidDate('2028-02-29'));
  assert.ok(!isValidDate('2027-02-29'));
  assert.ok(!isValidDate('2026-13-01'));
  assert.ok(!isValidDate('2026-1-01'));
  assert.ok(isValidTime('19:30'));
  assert.ok(!isValidTime('24:00'));
  assert.ok(!isValidTime('7:30'));
});

test('date arithmetic', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2026-12-15', -12), '2025-12-15');
  assert.equal(weekday('2026-12-01'), 2);              // Tuesday
  assert.equal(weekday('1969-12-31'), 3);              // Wednesday
  assert.equal(startOfWeek('2026-12-03'), '2026-11-29');
});

test('Eastern time to UTC across daylight saving time', () => {
  assert.equal(easternToUtc('2026-12-01', '19:00').toISOString(), '2026-12-02T00:00:00.000Z');
  assert.equal(easternToUtc('2026-07-01', '19:00').toISOString(), '2026-07-01T23:00:00.000Z');
  // DST ends Nov 1, 2026 at 2 a.m.; DST starts Mar 14, 2027
  assert.equal(easternToUtc('2026-10-31', '12:00').toISOString(), '2026-10-31T16:00:00.000Z');
  assert.equal(easternToUtc('2026-11-01', '12:00').toISOString(), '2026-11-01T17:00:00.000Z');
  assert.equal(easternToUtc('2027-03-14', '12:00').toISOString(), '2027-03-14T16:00:00.000Z');
});

test('current Eastern date', () => {
  const winter = Date.UTC(2026, 11, 2, 3, 30);         // 10:30 p.m. Dec 1 in Eastern time
  assert.deepEqual(nowEastern(winter), { date: '2026-12-01', time: '22:30' });
});

test('time formatting', () => {
  assert.equal(formatTime('19:00'), '7 p.m.');
  assert.equal(formatTime('09:30'), '9:30 a.m.');
  assert.equal(formatTime('12:00'), 'noon');
  assert.equal(formatTime('00:00'), 'midnight');
  assert.equal(formatTimeRange('19:00', '21:00'), '7–9 p.m.');
  assert.equal(formatTimeRange('11:00', '13:00'), '11 a.m.–1 p.m.');
  assert.equal(formatTimeRange('12:00', '14:00'), 'noon–2 p.m.');
  assert.equal(formatTimeRange('18:00', '19:30'), '6–7:30 p.m.');
  assert.equal(formatTimeRangeSpoken('19:00', '21:00'), '7 to 9 p.m.');
  assert.equal(formatDateShort('2026-12-01'), 'Tue, Dec 1');
  assert.equal(formatDateLong('2026-12-01', true), 'Tuesday, December 1, 2026');
});
