/* ==========================================================================
   PSG CALENDAR - time.js
   Date and time helpers.

   Dates are stored as "YYYY-MM-DD" text and times as 24-hour "HH:MM" text,
   always in Eastern time. Working with text (instead of JavaScript Date
   objects) means an event never shifts because a visitor's device is set
   to another time zone. Real moments in time are only needed for
   calendar files (.ics), which use easternToUtc().
   ========================================================================== */

import { TIME_ZONE } from './config.js';

const DAY_MS = 86400000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const WEEKDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n) {
  return String(n).padStart(2, '0');
}

/* ---------- checking and building dates ---------- */

export function daysInMonth(year, month) {          // month is 1-12
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDate(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function isValidTime(s) {
  return typeof s === 'string' && TIME_RE.test(s);
}

export function makeDate(y, m, d) {
  return `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
}

export function dateParts(s) {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

/* ---------- date arithmetic ---------- */

/* Days since 1970-01-01. */
export function dayNumber(s) {
  const { y, m, d } = dateParts(s);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDayNumber(n) {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(s, n) {
  return fromDayNumber(dayNumber(s) + n);
}

/* a minus b, in days */
export function diffDays(a, b) {
  return dayNumber(a) - dayNumber(b);
}

/* 0 = Sunday ... 6 = Saturday. 1970-01-01 was a Thursday. */
export function weekday(s) {
  return (((dayNumber(s) % 7) + 7) + 4) % 7;
}

export function startOfWeek(s) {
  return addDays(s, -weekday(s));
}

export function startOfMonth(s) {
  return s.slice(0, 8) + '01';
}

export function endOfMonth(s) {
  const { y, m } = dateParts(s);
  return makeDate(y, m, daysInMonth(y, m));
}

export function addMonths(s, n) {
  const { y, m, d } = dateParts(s);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12 + 1;
  return makeDate(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function minutesOf(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/* ---------- Eastern time ---------- */

let partsFormatter = null;

function zonedParts(ts) {
  if (!partsFormatter) {
    partsFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23'
    });
  }
  const o = {};
  for (const p of partsFormatter.formatToParts(new Date(ts))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second };
}

/* The current date and time in Eastern time. */
export function nowEastern(ts = Date.now()) {
  const p = zonedParts(ts);
  return { date: makeDate(p.y, p.m, p.d), time: `${pad(p.h)}:${pad(p.mi)}` };
}

/* Minutes Eastern time is ahead of UTC at a moment (-300 in winter, -240 in summer). */
function offsetMinutes(ts) {
  const p = zonedParts(ts);
  return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - ts) / 60000);
}

/* Turns an Eastern date and time into a real moment (a Date). Daylight
   saving time is handled by the browser's time zone data. */
export function easternToUtc(date, time = '00:00') {
  const { y, m, d } = dateParts(date);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const first = offsetMinutes(guess);
  let ts = guess - first * 60000;
  const second = offsetMinutes(ts);
  if (second !== first) ts = guess - second * 60000;
  return new Date(ts);
}

/* ---------- formatting for people ---------- */

export function formatDateShort(s) {                 // Tue, Dec 1
  const { m, d } = dateParts(s);
  return `${DAY_SHORT[weekday(s)]}, ${MONTH_SHORT[m - 1]} ${d}`;
}

export function formatMonthDay(s, withYear = false) { // Dec 1  /  Dec 1, 2026
  const { y, m, d } = dateParts(s);
  return `${MONTH_SHORT[m - 1]} ${d}${withYear ? ', ' + y : ''}`;
}

export function formatDateLong(s, withYear = false) { // Tuesday, December 1
  const { y, m, d } = dateParts(s);
  return `${DAY_NAMES[weekday(s)]}, ${MONTH_NAMES[m - 1]} ${d}${withYear ? ', ' + y : ''}`;
}

export function formatMonthYear(s) {                  // December 2026
  const { y, m } = dateParts(s);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/* 19:00 -> "7 p.m.", 19:30 -> "7:30 p.m.", 12:00 -> "noon" */
export function formatTime(t) {
  const total = minutesOf(t);
  if (total === 0) return 'midnight';
  if (total === 720) return 'noon';
  const h = Math.floor(total / 60);
  const mm = total % 60;
  const suffix = h < 12 ? 'a.m.' : 'p.m.';
  const h12 = h % 12 || 12;
  return mm ? `${h12}:${pad(mm)} ${suffix}` : `${h12} ${suffix}`;
}

function sameHalfOfDay(a, b) {
  const x = minutesOf(a), y = minutesOf(b);
  if (x === 0 || x === 720 || y === 0 || y === 720) return false;
  return (x < 720) === (y < 720);
}

/* "7–9 p.m.", "11 a.m.–1 p.m.", "noon–2 p.m." */
export function formatTimeRange(start, end) {
  const s = formatTime(start);
  const e = formatTime(end);
  if (sameHalfOfDay(start, end)) return `${s.replace(/ [ap]\.m\.$/, '')}–${e}`;
  return `${s}–${e}`;
}

/* The same range written out for screen readers: "7 to 9 p.m." */
export function formatTimeRangeSpoken(start, end) {
  const s = formatTime(start);
  const e = formatTime(end);
  if (sameHalfOfDay(start, end)) return `${s.replace(/ [ap]\.m\.$/, '')} to ${e}`;
  return `${s} to ${e}`;
}

/* Joins words for sentences: "A", "A and B", "A, B and C" */
export function joinList(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
