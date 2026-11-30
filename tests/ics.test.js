import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, escapeText, foldLine } from '../calendar/ics.js';
import { expand } from '../calendar/recurrence.js';

test('text escaping and line folding', () => {
  assert.equal(escapeText('a, b; c\\d\ne'), 'a\\, b\\; c\\\\d\\ne');
  const long = 'DESCRIPTION:' + 'x'.repeat(200);
  const folded = foldLine(long).split('\r\n');
  assert.ok(folded.every(l => Buffer.byteLength(l) <= 75));
  assert.equal(folded.map((l, i) => (i ? l.slice(1) : l)).join(''), long);
  const accented = foldLine('SUMMARY:' + 'é'.repeat(60)).split('\r\n');
  assert.ok(accented.every(l => Buffer.byteLength(l) <= 75));
});

test('events are written in UTC with status and links', () => {
  const events = [
    {
      id: 'senate', title: 'Senate meeting', category: 'senate-full', campus: 'west-lafayette',
      location: 'STEW 214', date: '2026-12-02', startTime: '19:00', endTime: '21:00',
      links: [{ type: 'minutes', url: 'https://example.com/m' }]
    },
    {
      id: 'statehouse', title: 'Purdue Day at the Statehouse', category: 'psg-wide', campus: 'all',
      location: 'Indiana Statehouse', date: '2027-02-10', allDay: true, cancelled: true, note: 'Weather'
    }
  ];
  const text = buildIcs(expand(events, '2026-12-01', '2027-03-01'), {
    stamp: '20261129T120000Z', pageUrlFor: o => `https://example.edu/calendar.html?event=${o.key}`
  });
  assert.match(text, /^BEGIN:VCALENDAR\r\n/);
  assert.match(text, /DTSTART:20261203T000000Z\r\nDTEND:20261203T020000Z/);
  assert.match(text, /SUMMARY:Senate meeting/);
  assert.match(text, /LOCATION:West Lafayette\\, STEW 214/);
  assert.match(text, /DTSTART;VALUE=DATE:20270210\r\nDTEND;VALUE=DATE:20270211/);
  assert.match(text, /SUMMARY:Cancelled: Purdue Day at the Statehouse/);
  assert.match(text, /STATUS:CANCELLED/);
  assert.match(text.replace(/\r\n /g, ''), /Minutes and votes: https:\/\/example.com\/m/);
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
});
