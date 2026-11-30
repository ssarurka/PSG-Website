/* ==========================================================================
   PSG CALENDAR - series.js
   Editing operations for admin mode. Each one takes an event and returns
   new event(s); nothing here touches the page or saves anything.

   For repeating events, admins choose a scope:
   - "this":   just this date   -> stored in event.changes[originalDate]
   - "future": this and future  -> the series ends the day before, and a new
                                   series starts on this date
   - "all":    all dates        -> the series itself changes
   ========================================================================== */

import { addDays, diffDays, weekday, WEEKDAY_CODES, isValidDate } from './time.js';
import { CHANGE_FIELDS, buildOccurrence, isRepeating, seriesDates } from './recurrence.js';

export function clone(x) {
  return x === undefined ? undefined : JSON.parse(JSON.stringify(x));
}

function same(a, b) {
  const norm = v => (v === undefined || v === null || v === '' || v === false ? '' : JSON.stringify(v));
  return norm(a) === norm(b);
}

function span(ev) {
  return isValidDate(ev.endDate) && isValidDate(ev.date) ? Math.max(0, diffDays(ev.endDate, ev.date)) : 0;
}

/* Extra days an event in the editor runs past its start date. */
function valuesSpan(v) {
  return isValidDate(v.endDate) && isValidDate(v.date) ? Math.max(0, diffDays(v.endDate, v.date)) : 0;
}

function cleanChanges(ev) {
  if (!ev.changes) return ev;
  for (const [key, change] of Object.entries(ev.changes)) {
    if (!change || !Object.keys(change).length) delete ev.changes[key];
  }
  if (!Object.keys(ev.changes).length) delete ev.changes;
  return ev;
}

/* Removes changes and skipped dates that no longer match the series. */
export function pruneOrphans(ev) {
  if (!isRepeating(ev)) {
    delete ev.changes;
    delete ev.skip;
    return ev;
  }
  const withoutSkips = new Set(seriesDates({ ...ev, skip: [] }));
  if (Array.isArray(ev.skip)) {
    ev.skip = ev.skip.filter(d => withoutSkips.has(d));
    if (!ev.skip.length) delete ev.skip;
  }
  if (ev.changes) {
    const dates = new Set(seriesDates(ev));
    for (const key of Object.keys(ev.changes)) if (!dates.has(key)) delete ev.changes[key];
  }
  return cleanChanges(ev);
}

/* The values the editor shows for one occurrence. */
export function occurrenceValues(o) {
  return {
    title: o.title,
    category: o.category,
    campus: o.campus,
    location: o.location,
    online: o.online,
    date: o.date,
    endDate: o.endDate,
    allDay: o.allDay,
    startTime: o.startTime,
    endTime: o.endTime,
    repeat: clone(o.event.repeat || null),
    cancelled: o.cancelled,
    note: o.note,
    description: o.description,
    links: clone(o.links || [])
  };
}

/* Which fields differ between two sets of editor values. Moving an event
   to another day changes "date"; its length is tracked through "endDate". */
export function changedFields(before, after) {
  const fields = [];
  for (const key of Object.keys(after)) {
    if (key === 'endDate') continue;
    if (!same(before[key], after[key])) fields.push(key);
  }
  const beforeSpan = valuesSpan(before);
  const afterSpan = valuesSpan(after);
  if (beforeSpan !== afterSpan) fields.push('endDate');
  return fields;
}

/* Fields that can't change for one date of a series. */
export function seriesOnlyFields(fields) {
  return fields.filter(f => f !== 'endDate' && !CHANGE_FIELDS.includes(f));
}

/* Moves a whole series by a number of days. */
export function shiftSeries(ev, delta) {
  const next = clone(ev);
  if (!delta) return next;
  next.date = addDays(next.date, delta);
  if (next.endDate) next.endDate = addDays(next.endDate, delta);
  if (isRepeating(next)) {
    if (next.repeat.until) next.repeat.until = addDays(next.repeat.until, delta);
    if (next.repeat.every === 'week' && Array.isArray(next.repeat.days)) {
      const shift = ((delta % 7) + 7) % 7;
      next.repeat.days = next.repeat.days.map(code => WEEKDAY_CODES[(WEEKDAY_CODES.indexOf(code) + shift) % 7]);
    }
  }
  if (Array.isArray(next.skip)) next.skip = next.skip.map(d => addDays(d, delta));
  if (next.changes) {
    const moved = {};
    for (const [key, change] of Object.entries(next.changes)) {
      const c = clone(change);
      if (c.date) c.date = addDays(c.date, delta);
      if (c.endDate) c.endDate = addDays(c.endDate, delta);
      moved[addDays(key, delta)] = c;
    }
    next.changes = moved;
  }
  return next;
}

/* Just this date. */
export function editOneDate(ev, originalDate, values, fields) {
  const next = clone(ev);
  const base = buildOccurrence({ ...next, changes: {} }, originalDate);
  const change = clone((next.changes && next.changes[originalDate]) || {});
  const baseSpan = span(next);

  for (const f of fields) {
    if (f === 'endDate') continue;
    if (!CHANGE_FIELDS.includes(f)) continue;
    if (same(values[f], base[f])) delete change[f];
    else change[f] = clone(values[f]);
  }
  if (fields.includes('endDate') || fields.includes('date')) {
    const valueSpan = valuesSpan(values);
    if (valueSpan === baseSpan) delete change.endDate;
    else change.endDate = values.endDate;
  }
  if (change.date === originalDate) delete change.date;

  next.changes = next.changes || {};
  next.changes[originalDate] = change;
  return cleanChanges(next);
}

/* All dates. occurrenceDate is where this date showed before editing (it
   may already have been moved). */
export function editAllDates(ev, originalDate, occurrenceDate, values, fields) {
  let next = clone(ev);
  let key = originalDate;

  if (fields.includes('date')) {
    const delta = diffDays(values.date, occurrenceDate);
    if (delta) {
      next = shiftSeries(next, delta);
      key = addDays(originalDate, delta);
    }
  }
  for (const f of fields) {
    if (f === 'date' || f === 'endDate') continue;
    const v = clone(values[f]);
    if (v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length)) delete next[f];
    else next[f] = v;
  }
  if (fields.includes('endDate')) {
    const valueSpan = valuesSpan(values);
    if (valueSpan > 0) next.endDate = addDays(next.date, valueSpan);
    else delete next.endDate;
  }
  if (next.allDay) {
    delete next.startTime;
    delete next.endTime;
  }

  // This date no longer needs its own copy of the fields just changed.
  if (next.changes && next.changes[key]) {
    for (const f of fields) delete next.changes[key][f];
    if (fields.includes('date')) delete next.changes[key].endDate;
  }
  // Cancelling or restoring every date overrides single-date cancellations.
  if (fields.includes('cancelled') && next.changes) {
    for (const change of Object.values(next.changes)) {
      delete change.cancelled;
      if (fields.includes('note')) delete change.note;
    }
  }
  return pruneOrphans(cleanChanges(next));
}

/* This and future dates. Returns [earlierPart, laterPart]; earlierPart is
   null when this is the first date (then every date changes). */
export function editFutureDates(ev, originalDate, occurrenceDate, values, fields, newId) {
  const dates = seriesDates(ev);
  if (!dates.length || dates[0] >= originalDate) {
    return [null, editAllDates(ev, originalDate, occurrenceDate, values, fields)];
  }
  const { before, after } = splitSeries(ev, originalDate, newId);
  return [before, editAllDates(after, originalDate, occurrenceDate, values, fields)];
}

/* Splits a series so the second part starts on originalDate. */
export function splitSeries(ev, originalDate, newId) {
  const before = clone(ev);
  before.repeat.until = addDays(originalDate, -1);
  if (Array.isArray(before.skip)) before.skip = before.skip.filter(d => d < originalDate);
  if (before.changes) {
    for (const key of Object.keys(before.changes)) if (key >= originalDate) delete before.changes[key];
  }
  pruneOrphans(before);

  const after = clone(ev);
  after.id = newId;
  const length = span(ev);
  after.date = originalDate;
  if (length) after.endDate = addDays(originalDate, length);
  if (Array.isArray(after.skip)) after.skip = after.skip.filter(d => d >= originalDate);
  if (after.changes) {
    for (const key of Object.keys(after.changes)) if (key < originalDate) delete after.changes[key];
  }
  if (after.repeat.every === 'week' && !Array.isArray(after.repeat.days)) {
    after.repeat.days = [WEEKDAY_CODES[weekday(ev.date)]];
  }
  pruneOrphans(after);
  return { before, after };
}

/* ---------- cancelling ---------- */

export function cancelDates(ev, originalDate, scope, cancelled, note, newId) {
  const values = { cancelled, note: cancelled ? note : '' };
  const fields = ['cancelled', 'note'];
  if (!isRepeating(ev) || scope === 'all') {
    const occ = buildOccurrence(ev, originalDate);
    return [null, editAllDates(ev, originalDate, occ.date, { ...values, date: occ.date }, fields)];
  }
  if (scope === 'this') return [null, editOneDate(ev, originalDate, values, fields)];
  const occ = buildOccurrence(ev, originalDate);
  return editFutureDates(ev, originalDate, occ.date, { ...values, date: occ.date }, fields, newId);
}

/* ---------- deleting ----------
   Returns the event to keep, or null when nothing is left. */

export function deleteDates(ev, originalDate, scope) {
  if (!isRepeating(ev) || scope === 'all') return null;
  const next = clone(ev);
  if (scope === 'this') {
    next.skip = [...new Set([...(next.skip || []), originalDate])].sort();
    if (next.changes) delete next.changes[originalDate];
  } else {
    next.repeat.until = addDays(originalDate, -1);
  }
  pruneOrphans(next);
  return seriesDates(next).length ? next : null;
}

/* ---------- IDs ---------- */

export function makeId(title, date, taken) {
  const slug = String(title || 'event')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '') || 'event';
  const base = `${slug}-${date}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}
