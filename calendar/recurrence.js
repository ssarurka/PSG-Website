/* ==========================================================================
   PSG CALENDAR - recurrence.js
   Turns saved events (including repeating ones) into the individual dates
   the calendar shows, called "occurrences".

   A saved event looks like this (empty fields are left out of the file):
   {
     "id": "senate-meeting-fall-2026",
     "title": "Student Senate meeting",
     "category": "senate-full",
     "campus": "west-lafayette",
     "location": "Stewart Center (STEW) 214",
     "date": "2026-08-26", "startTime": "19:00", "endTime": "21:00",
     "repeat": { "every": "week", "interval": 1, "days": ["WE"], "until": "2026-12-09" },
     "skip": ["2026-11-25"],                     <- dates removed from the series
     "changes": {                                <- edits to single dates,
       "2026-09-02": { "location": "PMU 118" }      keyed by the date's
     }                                              original date
   }

   repeat.every:  "week" or "month"
   repeat.days:   weekly only, e.g. ["MO", "WE"] (defaults to the start date's day)
   repeat.on:     monthly only: "weekday" (e.g. first Tuesday, the default),
                  "last-weekday" (e.g. last Friday) or "day" (e.g. the 15th)
   ========================================================================== */

import {
  addDays, dateParts, dayNumber, daysInMonth, diffDays, fromDayNumber, isValidDate,
  makeDate, weekday, formatMonthDay, joinList, DAY_NAMES, WEEKDAY_CODES
} from './time.js';

/* A series never produces more dates than this (protects against typos
   like an end date in 2062). */
export const MAX_OCCURRENCES = 400;

/* Fields one date of a repeating event can override. */
export const CHANGE_FIELDS = ['title', 'campus', 'location', 'online', 'date', 'startTime',
  'endTime', 'endDate', 'cancelled', 'note', 'description', 'links'];

const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth'];

export function isRepeating(ev) {
  return Boolean(ev && ev.repeat && (ev.repeat.every === 'week' || ev.repeat.every === 'month'));
}

export function repeatInterval(ev) {
  const n = Math.floor(Number(ev.repeat && ev.repeat.interval) || 1);
  return Math.max(1, n);
}

/* Weekday numbers (0 = Sunday) a weekly event repeats on. */
export function repeatWeekdays(ev) {
  const codes = ev.repeat && Array.isArray(ev.repeat.days) && ev.repeat.days.length
    ? ev.repeat.days
    : [WEEKDAY_CODES[weekday(ev.date)]];
  return [...new Set(codes.map(c => WEEKDAY_CODES.indexOf(c)).filter(i => i >= 0))].sort((a, b) => a - b);
}

/* Original dates of an event, oldest first, without skipped dates. */
export function seriesDates(ev) {
  if (!ev || !isValidDate(ev.date)) return [];
  if (!isRepeating(ev)) return [ev.date];

  const r = ev.repeat;
  const interval = repeatInterval(ev);
  const until = isValidDate(r.until) ? r.until : addDays(ev.date, 366);
  const skip = new Set(Array.isArray(ev.skip) ? ev.skip : []);
  const out = [];

  if (r.every === 'week') {
    const days = repeatWeekdays(ev);
    const firstSunday = dayNumber(ev.date) - weekday(ev.date);
    const start = dayNumber(ev.date);
    const end = dayNumber(until);
    for (let week = 0; firstSunday + week * 7 <= end; week += interval) {
      for (const day of days) {
        const n = firstSunday + week * 7 + day;
        if (n < start || n > end) continue;
        const date = fromDayNumber(n);
        if (!skip.has(date)) out.push(date);
        if (out.length >= MAX_OCCURRENCES) return out;
      }
    }
    return out;
  }

  // Monthly
  const { y, m, d } = dateParts(ev.date);
  const wd = weekday(ev.date);
  const nth = Math.ceil(d / 7);
  const mode = r.on || 'weekday';
  for (let k = 0; ; k += interval) {
    const total = y * 12 + (m - 1) + k;
    const yy = Math.floor(total / 12);
    const mm = total - yy * 12 + 1;
    const first = makeDate(yy, mm, 1);
    if (first > until) break;
    let date = null;
    if (mode === 'day') {
      if (d <= daysInMonth(yy, mm)) date = makeDate(yy, mm, d);
    } else if (mode === 'last-weekday') {
      const last = makeDate(yy, mm, daysInMonth(yy, mm));
      date = addDays(last, -((weekday(last) - wd + 7) % 7));
    } else {
      const firstMatch = addDays(first, (wd - weekday(first) + 7) % 7);
      const candidate = addDays(firstMatch, (nth - 1) * 7);
      if (candidate.slice(0, 7) === first.slice(0, 7)) date = candidate;
    }
    if (date && date >= ev.date && date <= until && !skip.has(date)) {
      out.push(date);
      if (out.length >= MAX_OCCURRENCES) break;
    }
  }
  return out;
}

/* One date of an event, with that date's changes applied. */
export function buildOccurrence(ev, originalDate) {
  const change = ev.changes && ev.changes[originalDate] ? ev.changes[originalDate] : null;
  const span = isValidDate(ev.endDate) ? Math.max(0, diffDays(ev.endDate, ev.date)) : 0;

  const o = {
    title: ev.title || '',
    campus: ev.campus || '',
    location: ev.location || '',
    online: ev.online || '',
    date: originalDate,
    startTime: ev.startTime || '',
    endTime: ev.endTime || '',
    endDate: '',
    cancelled: Boolean(ev.cancelled),
    note: ev.note || '',
    description: ev.description || '',
    links: Array.isArray(ev.links) ? ev.links : []
  };
  if (change) {
    for (const field of CHANGE_FIELDS) {
      if (field in change && change[field] !== undefined) o[field] = change[field];
    }
  }
  if (!(change && change.endDate)) o.endDate = addDays(o.date, span);

  const allDay = Boolean(ev.allDay);
  return {
    key: `${ev.id}@${originalDate}`,
    eventId: ev.id,
    originalDate,
    event: ev,
    category: ev.category,
    allDay,
    repeating: isRepeating(ev),
    changed: Boolean(change),
    ...o,
    start: allDay ? `${o.date}T00:00` : `${o.date}T${o.startTime}`,
    end: allDay ? `${addDays(o.endDate, 1)}T00:00` : `${o.endDate}T${o.endTime}`
  };
}

export function compareOccurrences(a, b) {
  if (a.start !== b.start) return a.start < b.start ? -1 : 1;
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  if (a.end !== b.end) return a.end < b.end ? -1 : 1;
  return a.title.localeCompare(b.title);
}

/* Every occurrence that overlaps the dates from..to (both included). */
export function expand(events, from, to) {
  const rangeStart = `${from}T00:00`;
  const rangeEnd = `${addDays(to, 1)}T00:00`;
  const out = [];
  for (const ev of events) {
    for (const date of seriesDates(ev)) {
      const o = buildOccurrence(ev, date);
      if (!isValidDate(o.date) || !isValidDate(o.endDate) || o.end <= o.start) continue;
      if (o.start < rangeEnd && o.end > rangeStart) out.push(o);
    }
  }
  return out.sort(compareOccurrences);
}

/* The last calendar day an occurrence touches (an event ending at
   midnight doesn't spill into the next day). */
export function lastDay(o) {
  if (o.allDay) return o.endDate;
  return o.endTime === '00:00' && o.endDate > o.date ? addDays(o.endDate, -1) : o.endDate;
}

/* Finds an occurrence from a link key like "senate-meeting@2026-12-02". */
export function findOccurrence(events, key) {
  if (typeof key !== 'string') return null;
  const at = key.lastIndexOf('@');
  if (at < 1) return null;
  const id = key.slice(0, at);
  const date = key.slice(at + 1);
  const ev = events.find(e => e.id === id);
  if (!ev || !seriesDates(ev).includes(date)) return null;
  return buildOccurrence(ev, date);
}

/* "Repeats weekly on Wednesdays through Dec 9" */
export function describeRepeat(ev) {
  if (!isRepeating(ev)) return '';
  const r = ev.repeat;
  const n = repeatInterval(ev);
  let text;
  if (r.every === 'week') {
    const names = repeatWeekdays(ev).map(i => DAY_NAMES[i] + 's');
    text = n === 1
      ? `Repeats weekly on ${joinList(names)}`
      : `Repeats every ${n} weeks on ${joinList(names)}`;
  } else {
    const { d } = dateParts(ev.date);
    const dayName = DAY_NAMES[weekday(ev.date)];
    const mode = r.on || 'weekday';
    const when = mode === 'day' ? `day ${d}`
      : mode === 'last-weekday' ? `the last ${dayName}`
        : `the ${ORDINALS[Math.ceil(d / 7)]} ${dayName}`;
    text = n === 1 ? `Repeats monthly on ${when}` : `Repeats every ${n} months on ${when}`;
  }
  if (isValidDate(r.until)) {
    const differentYear = r.until.slice(0, 4) !== ev.date.slice(0, 4);
    text += ` through ${formatMonthDay(r.until, differentYear)}`;
  }
  return text;
}
