/* ==========================================================================
   Builds the subscription feeds in feeds/ from data/events.json:
     feeds/all.ics          every public PSG event
     feeds/<category>.ics   one feed per category in calendar/config.js

   Usage:  node scripts/build-feeds.js [events file]
   The GitHub workflow (.github/workflows/calendar.yml) runs this after every
   change to the events and saves the result, so feeds stay current.
   A feed is only rewritten when its events actually changed.
   ========================================================================== */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CATEGORIES, SETTINGS } from '../calendar/config.js';
import { validateData } from '../calendar/validate.js';
import { expand } from '../calendar/recurrence.js';
import { buildIcs } from '../calendar/ics.js';
import { categoryInfo } from '../calendar/catalog.js';
import { nowEastern, addDays } from '../calendar/time.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = process.argv[2] || 'data/events.json';
const data = JSON.parse(await readFile(path.resolve(root, source), 'utf8'));
const { valid } = validateData(data);

// From a year ago to two years ahead. Calendar apps keep older events they
// already downloaded.
const today = nowEastern().date;
const occurrences = expand(valid, addDays(today, -365), addDays(today, 730));

const pageUrlFor = SETTINGS.calendarPageUrl
  ? o => `${SETTINGS.calendarPageUrl}?event=${encodeURIComponent(o.key).replace(/%40/g, '@')}`
  : null;

const feeds = [
  { file: 'feeds/all.ics', name: 'PSG calendar', test: () => true },
  ...CATEGORIES.map(c => ({
    file: `feeds/${c.id}.ics`,
    name: `PSG calendar: ${c.name}`,
    test: o => {
      const info = categoryInfo(o.category);
      return Boolean(info) && info.top.id === c.id;
    }
  }))
];

await mkdir(path.resolve(root, 'feeds'), { recursive: true });
const withoutStamp = text => text.replace(/^DTSTAMP:.*$/gm, '');

for (const feed of feeds) {
  const list = occurrences.filter(feed.test);
  const text = buildIcs(list, { name: feed.name, pageUrlFor });
  const target = path.resolve(root, feed.file);
  let previous = '';
  try { previous = await readFile(target, 'utf8'); } catch (e) { /* new feed */ }
  if (withoutStamp(previous) === withoutStamp(text)) {
    console.log(`unchanged  ${feed.file}`);
    continue;
  }
  await writeFile(target, text);
  console.log(`updated    ${feed.file} (${list.length} events)`);
}
