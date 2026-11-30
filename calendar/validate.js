/* ==========================================================================
   PSG CALENDAR - validate.js
   Mistake-proofing. The same checks run in three places:
   - the admin editor, before saving,
   - the public calendar, which skips any event with an error instead of
     breaking (the rest of the calendar still shows),
   - the automatic GitHub check (scripts/validate-events.js).

   Errors stop an event from being shown. Warnings only flag something
   that looks unusual, like a meeting at 3 a.m.
   ========================================================================== */

import { categoryInfo, isCampus, linkType } from './catalog.js';
import {
  addDays, isValidDate, isValidTime, minutesOf, diffDays, formatTime, formatMonthDay, WEEKDAY_CODES
} from './time.js';
import { seriesDates, isRepeating, MAX_OCCURRENCES, CHANGE_FIELDS } from './recurrence.js';

const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

function filled(v) {
  return typeof v === 'string' && v.trim() !== '';
}

export function isWebAddress(v) {
  if (!filled(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch (e) {
    return false;
  }
}

/* Checks date, times and links on an event or on one date's merged values. */
function checkWhenAndLinks(v, allDay, err, warn, prefix) {
  const label = prefix ? `${prefix}: ` : '';
  if (!isValidDate(v.date)) {
    err('date', `${label}Choose a date.`);
    return;
  }
  const endDate = filled(v.endDate) ? v.endDate : v.date;
  if (!isValidDate(endDate)) err('endDate', `${label}The end date isn’t a real date.`);

  if (allDay) {
    if (isValidDate(endDate) && endDate < v.date) err('endDate', `${label}The end date can’t be before the start date.`);
  } else {
    const startOk = isValidTime(v.startTime);
    const endOk = isValidTime(v.endTime);
    if (!startOk) err('startTime', `${label}Add a start time.`);
    if (!endOk) err('endTime', `${label}Add an end time.`);
    if (startOk && endOk && isValidDate(endDate)) {
      const length = diffDays(endDate, v.date) * 1440 + minutesOf(v.endTime) - minutesOf(v.startTime);
      if (length <= 0) {
        err('endTime', `${label}The end time must be after the start time.`);
      } else if (length > 12 * 60) {
        warn('endTime', `${label}This lasts more than 12 hours. Check the end time and date.`);
      }
      if (minutesOf(v.startTime) < 6 * 60) {
        const t = formatTime(v.startTime);
        warn('startTime', `${label}Starts at ${t}${t.endsWith('.') ? '' : '.'} Did you mean ${t === 'midnight' ? 'noon' : 'p.m.'}?`);
      }
    }
  }

  if (filled(v.online) && !isWebAddress(v.online)) {
    err('online', `${label}The online link must be a full web address starting with https://.`);
  }
  if (v.links !== undefined && !Array.isArray(v.links)) {
    err('links', `${label}Links aren’t in the right format.`);
  } else if (Array.isArray(v.links)) {
    v.links.forEach((link, i) => {
      const n = i + 1;
      if (!link || !linkType(link.type)) err('links', `${label}Link ${n}: choose a type.`);
      else if (!isWebAddress(link.url)) err('links', `${label}Link ${n}: add a full web address starting with https://.`);
      else if (link.type === 'other' && !filled(link.label)) err('links', `${label}Link ${n}: give it a short label.`);
    });
  }
}

/* Returns { errors: [{field, message}], warnings: [{field, message}] } */
export function validateEvent(ev) {
  const errors = [];
  const warnings = [];
  const err = (field, message) => errors.push({ field, message });
  const warn = (field, message) => warnings.push({ field, message });

  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
    err('event', 'This entry isn’t an event.');
    return { errors, warnings };
  }

  if (!filled(ev.id) || !ID_RE.test(ev.id)) err('id', 'Needs an ID made of lowercase letters, numbers and dashes.');
  if (!filled(ev.title)) err('title', 'Add a title.');
  else if (ev.title.length > 120) err('title', 'Keep the title under 120 characters.');

  const cat = categoryInfo(ev.category);
  if (!cat) err('category', 'Choose a body.');
  else if (!cat.isLeaf) err('category', `Choose which part of ${cat.name} this is for.`);

  if (!isCampus(ev.campus)) err('campus', 'Choose a campus.');
  if (!filled(ev.location) && !filled(ev.online)) err('location', 'Add a location, an online link, or both.');

  checkWhenAndLinks(ev, Boolean(ev.allDay), err, warn, '');

  // Repeating events
  if (ev.repeat !== undefined && ev.repeat !== null) {
    const r = ev.repeat;
    if (!isRepeating(ev)) {
      err('repeat', 'Choose how often this repeats.');
    } else {
      const interval = Number(r.interval === undefined ? 1 : r.interval);
      if (!Number.isInteger(interval) || interval < 1 || interval > 12) err('repeat', 'Repeat every 1 to 12 weeks or months.');
      if (r.every === 'week' && r.days !== undefined) {
        if (!Array.isArray(r.days) || !r.days.length || r.days.some(d => !WEEKDAY_CODES.includes(d))) {
          err('repeat', 'Pick at least one day of the week.');
        }
      }
      if (r.every === 'month' && r.on !== undefined && !['weekday', 'last-weekday', 'day'].includes(r.on)) {
        err('repeat', 'Choose which day of the month this repeats on.');
      }
      if (!isValidDate(r.until)) {
        err('until', 'Choose the last date this repeats.');
      } else if (isValidDate(ev.date) && r.until < ev.date) {
        err('until', 'The last date can’t be before the first date.');
      } else if (isValidDate(ev.date) && diffDays(r.until, ev.date) > 400) {
        warn('until', 'This repeats for more than a year. Most PSG meetings are set one semester at a time.');
      }
    }
  }

  if (ev.skip !== undefined && (!Array.isArray(ev.skip) || ev.skip.some(d => !isValidDate(d)))) {
    err('skip', 'The list of skipped dates has a date that isn’t real.');
  }

  // Edits to single dates
  if (ev.changes !== undefined) {
    if (typeof ev.changes !== 'object' || ev.changes === null || Array.isArray(ev.changes)) {
      err('changes', 'The changes to single dates aren’t in the right format.');
    } else if (errors.length === 0) {
      const dates = new Set(seriesDates(ev));
      if (dates.size >= MAX_OCCURRENCES) err('until', `This repeats more than ${MAX_OCCURRENCES} times. Check the last date.`);
      for (const [date, change] of Object.entries(ev.changes)) {
        if (!isValidDate(date)) {
          err('changes', `A change is saved under "${date}", which isn’t a real date.`);
          continue;
        }
        if (!dates.has(date)) {
          warn('changes', `The change for ${formatMonthDay(date, true)} no longer matches a date in this series, so it’s ignored.`);
          continue;
        }
        if (!change || typeof change !== 'object') {
          err('changes', `The change for ${formatMonthDay(date)} isn’t in the right format.`);
          continue;
        }
        const merged = {};
        for (const f of CHANGE_FIELDS) merged[f] = f in change ? change[f] : ev[f];
        if (!('date' in change)) merged.date = date;
        if (!filled(change.endDate)) {
          const span = isValidDate(ev.endDate) && isValidDate(ev.date) ? Math.max(0, diffDays(ev.endDate, ev.date)) : 0;
          merged.endDate = isValidDate(merged.date) ? addDays(merged.date, span) : '';
        }
        if (!filled(merged.location) && !filled(merged.online)) {
          err('changes', `${formatMonthDay(date)}: add a location, an online link, or both.`);
        }
        checkWhenAndLinks(merged, Boolean(ev.allDay), (f, m) => err('changes', m), (f, m) => warn('changes', m),
          formatMonthDay(date));
      }
    }
  } else if (errors.length === 0 && isRepeating(ev) && seriesDates(ev).length >= MAX_OCCURRENCES) {
    err('until', `This repeats more than ${MAX_OCCURRENCES} times. Check the last date.`);
  }

  return { errors, warnings };
}

/* Checks a whole events file.
   Returns { results: [{index, id, title, errors, warnings}], valid: [events],
             errorCount, warningCount } */
export function validateData(data) {
  const results = [];
  const valid = [];
  const seen = new Set();
  let errorCount = 0;
  let warningCount = 0;

  if (!data || !Array.isArray(data.events)) {
    return {
      results: [{ index: -1, id: '', title: '', errors: [{ field: 'events', message: 'The file has no "events" list.' }], warnings: [] }],
      valid, errorCount: 1, warningCount: 0
    };
  }

  data.events.forEach((ev, index) => {
    const r = validateEvent(ev);
    if (ev && filled(ev.id)) {
      if (seen.has(ev.id)) r.errors.push({ field: 'id', message: `Another event already uses the ID "${ev.id}".` });
      seen.add(ev.id);
    }
    errorCount += r.errors.length;
    warningCount += r.warnings.length;
    results.push({ index, id: ev && ev.id, title: ev && ev.title, ...r });
    if (!r.errors.length) valid.push(ev);
  });

  return { results, valid, errorCount, warningCount };
}
