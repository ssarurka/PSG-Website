/* ==========================================================================
   PSG CALENDAR - serialize.js
   Writes the events file in one consistent shape: fields in a fixed order,
   empty fields left out, events sorted by date. This keeps each save's
   change on GitHub small and easy to read.
   ========================================================================== */

const EVENT_KEYS = ['id', 'title', 'category', 'campus', 'location', 'online', 'date', 'endDate',
  'allDay', 'startTime', 'endTime', 'repeat', 'skip', 'cancelled', 'note', 'description', 'links', 'changes'];
const REPEAT_KEYS = ['every', 'interval', 'days', 'on', 'until'];
const CHANGE_KEYS = ['date', 'endDate', 'startTime', 'endTime', 'title', 'campus', 'location', 'online',
  'cancelled', 'note', 'description', 'links'];
const LINK_KEYS = ['type', 'label', 'url'];

export const FILE_NOTE = 'PSG calendar events. Edit them from the calendar page’s admin mode; see docs/calendar.md for what each field means.';

function isEmpty(v) {
  return v === undefined || v === null || v === '' || v === false ||
    (Array.isArray(v) && v.length === 0) ||
    (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0);
}

function pick(obj, keys, keepEmpty = false) {
  const out = {};
  for (const k of keys) {
    if (!(k in obj)) continue;
    if (!keepEmpty && isEmpty(obj[k])) continue;
    if (obj[k] === undefined) continue;
    out[k] = obj[k];
  }
  return out;
}

function cleanLinks(links) {
  return (links || []).map(l => pick({ ...l, label: l.type === 'other' ? l.label : (l.label || '') }, LINK_KEYS));
}

export function cleanEvent(ev) {
  const e = { ...ev };
  if (e.repeat) {
    const r = pick(e.repeat, REPEAT_KEYS);
    if (r.interval === 1 || r.interval === '1') delete r.interval;
    else if (r.interval) r.interval = Number(r.interval);
    e.repeat = r.every ? r : undefined;
  }
  if (e.allDay) {
    delete e.startTime;
    delete e.endTime;
  }
  if (e.endDate && e.endDate === e.date) delete e.endDate;
  if (Array.isArray(e.links)) e.links = cleanLinks(e.links);
  if (Array.isArray(e.skip)) e.skip = [...new Set(e.skip)].sort();
  if (e.changes) {
    const changes = {};
    for (const key of Object.keys(e.changes).sort()) {
      const c = e.changes[key] || {};
      // In a change, an empty value is meaningful (for example, clearing
      // the online link for one date), so empty strings and false stay.
      const cleaned = pick(c, CHANGE_KEYS, true);
      if (Array.isArray(cleaned.links)) cleaned.links = cleanLinks(cleaned.links);
      if (Object.keys(cleaned).length) changes[key] = cleaned;
    }
    e.changes = changes;
  }
  return pick(e, EVENT_KEYS);
}

function compareEvents(a, b) {
  if ((a.date || '') !== (b.date || '')) return (a.date || '') < (b.date || '') ? -1 : 1;
  if ((a.startTime || '') !== (b.startTime || '')) return (a.startTime || '') < (b.startTime || '') ? -1 : 1;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

export function serializeData(data) {
  const events = (data.events || []).map(cleanEvent).sort(compareEvents);
  return JSON.stringify({ note: FILE_NOTE, events }, null, 2) + '\n';
}
