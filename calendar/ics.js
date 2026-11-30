/* ==========================================================================
   PSG CALENDAR - ics.js
   Builds calendar files (.ics) that Google Calendar, Outlook and Apple
   Calendar can open. Used by the "Add to calendar" button and by the
   subscription feeds (scripts/build-feeds.js).

   Times are written in UTC (ending in "Z"), which every calendar app reads
   the same way, so daylight saving time can't trip anyone up.
   ========================================================================== */

import { TIME_ZONE } from './config.js';
import { addDays, easternToUtc } from './time.js';
import { categoryInfo, campusName, linkLabel } from './catalog.js';

const encoder = new TextEncoder();

/* Escapes text values (RFC 5545, section 3.3.11). */
export function escapeText(s) {
  return String(s)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/* Lines longer than 75 bytes are split, continuing with a space. */
export function foldLine(line) {
  if (encoder.encode(line).length <= 75) return line;
  const parts = [];
  let current = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
      limit = 74;        // continuation lines start with a space
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export function utcStamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function compactDate(d) {
  return d.replace(/-/g, '');
}

function eventLines(o, stamp, pageUrl) {
  const info = categoryInfo(o.category);
  const lines = ['BEGIN:VEVENT'];
  lines.push(`UID:${o.eventId}-${o.originalDate}@psg-calendar`);
  lines.push(`DTSTAMP:${stamp}`);
  if (o.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${compactDate(o.date)}`);
    lines.push(`DTEND;VALUE=DATE:${compactDate(addDays(o.endDate, 1))}`);
  } else {
    lines.push(`DTSTART:${utcStamp(easternToUtc(o.date, o.startTime))}`);
    lines.push(`DTEND:${utcStamp(easternToUtc(o.endDate, o.endTime))}`);
  }
  lines.push(`SUMMARY:${escapeText((o.cancelled ? 'Cancelled: ' : '') + o.title)}`);

  const place = [o.campus && o.campus !== 'all' ? campusName(o.campus) : '', o.location]
    .filter(Boolean).join(', ') || (o.online ? 'Online' : '');
  if (place) lines.push(`LOCATION:${escapeText(place)}`);

  const about = [];
  if (info) about.push(info.tag);
  if (o.cancelled) about.push(o.note ? `Cancelled: ${o.note}` : 'Cancelled');
  else if (o.note) about.push(o.note);
  if (o.description) about.push(o.description);
  if (o.online) about.push(`Join online: ${o.online}`);
  for (const link of o.links || []) about.push(`${linkLabel(link)}: ${link.url}`);
  if (pageUrl) about.push(`Details: ${pageUrl}`);
  lines.push(`DESCRIPTION:${escapeText(about.join('\n\n'))}`);

  if (pageUrl) lines.push(`URL:${pageUrl}`);
  if (info) lines.push(`CATEGORIES:${escapeText(info.top.name)}`);
  lines.push(`STATUS:${o.cancelled ? 'CANCELLED' : 'CONFIRMED'}`);
  lines.push('TRANSP:OPAQUE');
  lines.push('END:VEVENT');
  return lines;
}

/* occurrences: from recurrence.expand(). pageUrlFor(o): link back to the
   event on the PSG site, or '' when the address isn't known. */
export function buildIcs(occurrences, { name = 'PSG calendar', stamp, pageUrlFor } = {}) {
  const now = stamp || utcStamp(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Purdue Student Government//PSG Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`,
    `X-WR-TIMEZONE:${TIME_ZONE}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H'
  ];
  for (const o of occurrences) {
    lines.push(...eventLines(o, now, pageUrlFor ? pageUrlFor(o) : ''));
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
