/* ==========================================================================
   PSG CALENDAR - home-strip.js
   The "Upcoming events" strip on the home page: the next three events,
   each linking to its details on calendar.html.
   ========================================================================== */

import { SETTINGS, TIME_ZONE_LABEL } from './config.js';
import * as T from './time.js';
import { expand, lastDay } from './recurrence.js';
import { validateData } from './validate.js';
import { categoryInfo, campusName } from './catalog.js';
import { h, breakable } from './dom.js';

const list = document.getElementById('homeEvents');
// On your own computer, index.html?sample shows the made-up sample events.
const sample = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('sample');

function whenText(o) {
  if (o.allDay) return o.endDate > o.date ? `Through ${T.formatMonthDay(o.endDate)}` : 'All day';
  if (lastDay(o) > o.date) return `${T.formatTime(o.startTime)} – ${T.formatDateShort(o.endDate)}, ${T.formatTime(o.endTime)} ${TIME_ZONE_LABEL}`;
  return `${T.formatTimeRange(o.startTime, o.endTime)} ${TIME_ZONE_LABEL}`;
}

function card(o) {
  const info = categoryInfo(o.category);
  const place = o.location || (o.online ? 'Online' : '');
  const campus = o.campus && o.campus !== 'all' ? campusName(o.campus) : '';
  const now = T.nowEastern().date;
  const date = o.date < now ? now : o.date;
  return h('li', {},
    h('a', {
      class: 'home-event' + (o.cancelled ? ' is-cancelled' : ''),
      href: `calendar.html?${sample ? 'sample&' : ''}event=${encodeURIComponent(o.key).replace(/%40/g, '@')}`,
      style: { '--c': info.top.color, '--ct': info.top.text }
    },
    h('span', { class: 'home-event-date' }, T.formatDateShort(date)),
    h('span', {}, h('span', { class: 'cal-tag' }, info.tag)),
    h('h3', {}, breakable(o.title)),
    h('p', {}, o.cancelled ? `Cancelled${o.note ? `: ${breakable(o.note)}` : ''}` : whenText(o)),
    place ? h('p', {}, breakable([campus, place].filter(Boolean).join(' · '))) : null));
}

async function show() {
  try {
    const res = await fetch(sample ? SETTINGS.sampleEventsUrl : SETTINGS.eventsUrl, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { valid } = validateData(await res.json());
    const now = T.nowEastern();
    const stamp = `${now.date}T${now.time}`;
    const next = expand(valid, now.date, T.addDays(now.date, 365))
      .filter(o => o.end > stamp)
      .slice(0, 3);
    if (!next.length) {
      list.replaceChildren(h('li', { class: 'home-events-empty' },
        'No upcoming events are posted right now. ',
        h('a', { href: 'calendar.html' }, 'See the calendar'), '.'));
      return;
    }
    list.replaceChildren(...next.map(card));
  } catch (e) {
    console.error('Home page events could not load.', e);
    list.replaceChildren(h('li', { class: 'home-events-empty' },
      'Events couldn’t load right now. ', h('a', { href: 'calendar.html' }, 'Open the calendar'), '.'));
  }
}

if (list) show();
