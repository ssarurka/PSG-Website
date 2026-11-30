/* ==========================================================================
   PSG CALENDAR - calendar.js
   The public calendar on calendar.html.

   1. Setup and state (view, date, open day, filters) kept in the address bar
   2. Loading events
   3. Toolbar and filters
   4. Month and week views
   5. Upcoming view
   6. Day panel and event details
   7. Add to calendar, copy link, subscribe
   8. Admin mode hand-off (admin.js loads only when someone signs in)
   ========================================================================== */

import { CATEGORIES, CAMPUSES, SETTINGS, TIME_ZONE_LABEL } from './config.js';
import * as T from './time.js';
import { expand, describeRepeat, findOccurrence, lastDay } from './recurrence.js';
import { validateData } from './validate.js';
import { categoryInfo, campusName, linkLabel } from './catalog.js';
import { buildIcs } from './ics.js';
import { h, icon, joinNodes, breakable } from './dom.js';


/* ==========================================================================
   1. SETUP AND STATE
   ========================================================================== */

const VIEWS = ['upcoming', 'week', 'month'];
const VIEW_LABELS = { upcoming: 'Upcoming', week: 'Week', month: 'Month' };
const TYPE_OPTIONS = [
  { id: 'repeating', name: 'Repeating' },
  { id: 'one-time', name: 'One-time' }
];
const PX_PER_HOUR = 56;
const ADMIN_SESSION_KEY = 'psg-calendar-admin';

const isLocal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname) ||
  location.hostname.endsWith('.localhost');
const sampleMode = isLocal && new URLSearchParams(location.search).has('sample');
const testBranch = isLocal ? new URLSearchParams(location.search).get('branch') : null;
const phone = window.matchMedia('(max-width: 640px)');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const root = document.getElementById('calendar');
const els = {};

const state = {
  view: 'month',
  date: today(),
  day: null,          // open day panel (month and week views)
  event: null,        // open event, "eventId@originalDate"
  filters: { body: new Set(), campus: new Set(), type: new Set() },   // empty = all
  upCount: SETTINGS.upcomingPageSize,
  focusDate: null
};

let events = [];               // events that passed the checks
let rawData = { events: [] };  // the file as loaded (admin mode edits this)
let loaded = false;
let loadError = false;
/* Once admin mode has loaded the latest events from GitHub, the copy on
   this server must not replace them (it can be older, and it can arrive
   later because both load at the same time after a reload). */
let adminOwnsData = false;
/* While a signed-in admin's events are still loading, an event link that
   the server's copy doesn't know yet (say, one just saved) is kept. */
let adminLoading = false;
let upObserver = null;

/* Admin mode plugs into these. */
const hooks = { eventActions: null, dayActions: null };

function today() {
  return T.nowEastern().date;
}

function defaultView() {
  return phone.matches ? 'upcoming' : 'month';
}

function readUrl() {
  const p = new URLSearchParams(location.search);
  const view = p.get('view');
  const event = p.get('event');
  state.view = VIEWS.includes(view) ? view : (event ? 'month' : defaultView());
  state.date = T.isValidDate(p.get('date')) ? p.get('date') : today();
  state.day = T.isValidDate(p.get('day')) ? p.get('day') : null;
  state.event = event || null;
  // Filters are comma-separated lists, e.g. body=senate-ia,senate-fa
  const list = key => (p.get(key) || '').split(',').map(x => x.trim()).filter(Boolean);
  state.filters.body = new Set(list('body').flatMap(id => {
    const top = CATEGORIES.find(c => c.id === id);
    if (top) return leavesOf(top);
    const info = categoryInfo(id);
    return info && info.isLeaf ? [id] : [];
  }));
  state.filters.campus = new Set(list('campus').filter(id => CAMPUSES.some(c => c.id === id)));
  state.filters.type = new Set(list('type').filter(id => TYPE_OPTIONS.some(t => t.id === id)));
  tidyFilters();
  state.upCount = SETTINGS.upcomingPageSize;
}

/* push = true adds a Back-button step; false just updates the address. */
function writeUrl(push) {
  const p = new URLSearchParams();
  if (sampleMode) p.set('sample', '');
  if (testBranch) p.set('branch', testBranch);
  p.set('view', state.view);
  if (state.view !== 'upcoming') p.set('date', state.date);
  if (state.day && state.view !== 'upcoming') p.set('day', state.day);
  if (state.event) p.set('event', state.event);
  for (const group of Object.keys(state.filters)) {
    const value = filterParam(group);
    if (value) p.set(group, value);
  }
  const query = p.toString().replace(/=(?=&|$)/g, '').replace(/%40/g, '@').replace(/%2C/g, ',');
  history[push ? 'pushState' : 'replaceState'](null, '', `${location.pathname}?${query}`);
}

/* An event link (?event=...) opens that event's day. */
function resolveEventLink() {
  if (!state.event) return;
  const o = findOccurrence(events, state.event);
  if (!o) {
    if (loaded && !adminLoading) {
      state.event = null;
      writeUrl(false);
    }
    return;
  }
  if (state.view === 'upcoming') return;
  if (!state.day) {
    state.day = o.date;
    state.date = o.date;
  }
}

function announce(message) {
  els.live.textContent = '';
  window.setTimeout(() => { els.live.textContent = message; }, 60);
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}


/* ==========================================================================
   2. LOADING EVENTS
   ========================================================================== */

function eventsUrl() {
  return sampleMode ? SETTINGS.sampleEventsUrl : SETTINGS.eventsUrl;
}

async function loadEvents() {
  try {
    const res = await fetch(eventsUrl(), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!adminOwnsData) setData(json);
  } catch (e) {
    console.error('Calendar: could not load events.', e);
    if (adminOwnsData) return;
    loadError = true;
    render();
  }
}

/* Replaces the calendar's events (also called by admin mode after saving). */
function setData(data) {
  rawData = data && typeof data === 'object' ? data : { events: [] };
  const report = validateData(rawData);
  for (const r of report.results) {
    if (r.errors.length) {
      console.warn(`Calendar: skipped "${r.title || r.id || 'an event'}" because of: ` +
        r.errors.map(e => e.message).join(' '));
    }
  }
  events = report.valid;
  loaded = true;
  loadError = false;
  resolveEventLink();
  render();
}

/* Occurrences between two dates that pass the filters. */
function visibleBetween(from, to) {
  const f = state.filters;
  return expand(events, from, to).filter(o =>
    (!f.body.size || f.body.has(o.category)) &&
    (!f.campus.size || f.campus.has(o.campus) || o.campus === 'all') &&
    (!f.type.size || f.type.has(o.repeating ? 'repeating' : 'one-time')));
}

function groupByDay(occurrences, from, to) {
  const map = new Map();
  for (const o of occurrences) {
    const first = o.date > from ? o.date : from;
    const last = lastDay(o) < to ? lastDay(o) : to;
    for (let d = first; d <= last; d = T.addDays(d, 1)) {
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(o);
    }
  }
  return map;
}


/* ==========================================================================
   3. TOOLBAR AND FILTERS
   ========================================================================== */

function buildShell() {
  els.adminSlot = h('div', { class: 'cal-admin-slot' });

  els.viewButtons = VIEWS.map(v => h('button', {
    type: 'button', 'data-view': v, 'aria-pressed': 'false', onclick: () => setView(v)
  }, VIEW_LABELS[v]));

  els.prev = h('button', { type: 'button', class: 'cal-iconbtn', onclick: () => step(-1) }, icon('left'));
  els.next = h('button', { type: 'button', class: 'cal-iconbtn', onclick: () => step(1) }, icon('right'));
  els.todayBtn = h('button', { type: 'button', class: 'cal-textbtn', onclick: goToday }, 'Today');
  els.title = h('h2', { class: 'cal-title', id: 'calTitle' });
  els.nav = h('div', { class: 'cal-nav' }, els.prev, els.todayBtn, els.next);

  els.filters = h('div', { class: 'cal-filters', role: 'group', 'aria-label': 'Filters' });
  els.clear = h('button', { type: 'button', class: 'cal-textbtn cal-clear', hidden: true, onclick: clearFilters }, 'Clear filters');

  els.main = h('div', { class: 'cal-main' });
  els.panel = h('aside', { class: 'cal-panel', id: 'calPanel', hidden: true, 'aria-labelledby': 'calPanelTitle' });
  els.live = h('p', { class: 'sr-only', 'aria-live': 'polite' });

  root.replaceChildren(
    els.adminSlot,
    h('div', { class: 'cal-toolbar' },
      h('div', { class: 'cal-bar' },
        els.nav,
        els.title,
        h('div', { class: 'cal-views', role: 'group', 'aria-label': 'Calendar view' }, els.viewButtons)),
      h('div', { class: 'cal-bar cal-bar-filters' }, els.filters, els.clear)),
    els.body = h('div', { class: 'cal-body' }, els.main, els.panel),
    els.live
  );
  buildFilters();
}

function renderToolbar() {
  for (const b of els.viewButtons) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
  const upcoming = state.view === 'upcoming';
  els.nav.hidden = upcoming;
  if (state.view === 'month') {
    els.title.textContent = T.formatMonthYear(state.date);
    els.prev.setAttribute('aria-label', 'Previous month');
    els.next.setAttribute('aria-label', 'Next month');
  } else if (state.view === 'week') {
    const ws = T.startOfWeek(state.date);
    const we = T.addDays(ws, 6);
    els.title.textContent = `${T.formatMonthDay(ws)} – ${T.formatMonthDay(we, true)}`;
    els.prev.setAttribute('aria-label', 'Previous week');
    els.next.setAttribute('aria-label', 'Next week');
  } else {
    els.title.textContent = 'Upcoming events';
  }
  updateFilters();
}

function setView(view) {
  if (view === state.view) return;
  state.view = view;
  state.upCount = SETTINGS.upcomingPageSize;
  if (view === 'upcoming') state.day = null;
  writeUrl(true);
  render();
}

function step(direction) {
  state.date = state.view === 'month'
    ? T.addMonths(T.startOfMonth(state.date), direction)
    : T.addDays(state.date, 7 * direction);
  state.focusDate = null;
  writeUrl(true);
  render();
  announce(els.title.textContent);
}

function goToday() {
  state.date = today();
  state.focusDate = today();
  writeUrl(true);
  render();
  announce(els.title.textContent);
}

/* --- Filter menus: Body (with sub-options), Campus, Type ---
   Each menu is a list of checkboxes, so visitors can pick any mix (say,
   two Senate committees and Cabinet office hours). Nothing picked means
   "All". Picking a body with sub-options (Senate) picks all of them and
   shows them, so any can be unpicked; the body then shows as partly
   picked. */

const filterGroups = [];

/* The categories events are filed under, for one top-level body. */
function leavesOf(top) {
  return top.children && top.children.length ? top.children.map(c => c.id) : [top.id];
}

function optionsOf(group) {
  if (group === 'body') return CATEGORIES.flatMap(leavesOf);
  if (group === 'campus') return CAMPUSES.map(c => c.id);
  return TYPE_OPTIONS.map(t => t.id);
}

/* Picking every option is the same as "All". */
function tidyFilters() {
  for (const [group, selected] of Object.entries(state.filters)) {
    if (selected.size && optionsOf(group).every(id => selected.has(id))) selected.clear();
  }
}

function hasFilters() {
  return Object.values(state.filters).some(selected => selected.size > 0);
}

/* For the address bar: a fully picked body is written as its own id. */
function filterParam(group) {
  const selected = state.filters[group];
  if (!selected.size) return '';
  if (group !== 'body') return optionsOf(group).filter(id => selected.has(id)).join(',');
  const out = [];
  for (const top of CATEGORIES) {
    const leaves = leavesOf(top);
    const picked = leaves.filter(id => selected.has(id));
    if (picked.length === leaves.length && leaves.length > 1) out.push(top.id);
    else out.push(...picked);
  }
  return out.join(',');
}

function option(kind, value, text, color) {
  return h('label', { class: 'cal-option' },
    color ? h('span', { class: 'cal-dot', style: { '--c': color } }) : null,
    h('span', { class: 'cal-option-text' }, text),
    h('input', { type: 'checkbox', 'data-kind': kind, value }));
}

function buildFilters() {
  const bodyOptions = [option('all', 'all', 'All')];
  for (const top of CATEGORIES) {
    const hasChildren = Boolean(top.children && top.children.length);
    bodyOptions.push(option(hasChildren ? 'top' : 'item', top.id, top.name, top.color));
    if (hasChildren) {
      bodyOptions.push(h('div', { class: 'cal-sub', 'data-parent': top.id, role: 'group', 'aria-label': `${top.name} options`, hidden: true },
        top.children.map(c => option('item', c.id, c.name))));
    }
  }
  const groups = [
    { id: 'body', label: 'Body', options: bodyOptions },
    { id: 'campus', label: 'Campus', options: [option('all', 'all', 'All campuses'), ...CAMPUSES.map(c => option('item', c.id, c.name))] },
    { id: 'type', label: 'Type', options: [option('all', 'all', 'All events'), ...TYPE_OPTIONS.map(t => option('item', t.id, t.name))] }
  ];

  for (const g of groups) {
    const value = h('span', { class: 'cal-filter-value' });
    const button = h('button', {
      type: 'button', class: 'cal-filter-btn', 'aria-expanded': 'false', 'aria-controls': `calf-${g.id}`
    }, h('span', { class: 'cal-filter-label' }, `${g.label}:`), ' ', value, icon('down'));
    const pop = h('div', { class: 'cal-pop', id: `calf-${g.id}`, hidden: true },
      h('fieldset', {}, h('legend', { class: 'cal-pop-legend' }, `${g.label}: pick any`), g.options));
    const wrap = h('div', { class: 'cal-filter' }, button, pop);
    button.addEventListener('click', () => togglePop(g.id));
    pop.addEventListener('change', e => onFilterChange(g.id, e.target));
    pop.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        togglePop(g.id, false);
        button.focus();
      }
    });
    filterGroups.push({ id: g.id, button, pop, value, wrap });
    els.filters.append(wrap);
  }

  // A click anywhere outside the filter menus closes them.
  document.addEventListener('click', e => {
    if (!filterGroups.some(g => g.wrap.contains(e.target))) togglePop(null, false);
  });
}

function togglePop(id, open) {
  for (const g of filterGroups) {
    const show = g.id === id ? (open === undefined ? g.pop.hidden : open) : false;
    g.pop.hidden = !show;
    g.button.setAttribute('aria-expanded', String(show));
  }
}

function onFilterChange(group, input) {
  if (!input || input.type !== 'checkbox') return;
  const selected = state.filters[group];
  const kind = input.dataset.kind;
  if (kind === 'all') {
    selected.clear();
  } else if (kind === 'top') {
    const leaves = leavesOf(CATEGORIES.find(c => c.id === input.value));
    const allPicked = leaves.every(id => selected.has(id));
    for (const id of leaves) {
      if (allPicked) selected.delete(id);
      else selected.add(id);
    }
  } else if (input.checked) {
    selected.add(input.value);
  } else {
    selected.delete(input.value);
  }
  tidyFilters();
  state.upCount = SETTINGS.upcomingPageSize;
  writeUrl(false);
  render();
  announceResults();
}

function clearFilters() {
  for (const selected of Object.values(state.filters)) selected.clear();
  writeUrl(false);
  render();
  announceResults();
  filterGroups[0].button.focus();
}

function announceResults() {
  if (state.view === 'upcoming') {
    announce(`${plural(upcomingList().length, 'upcoming event')} match your filters.`);
    return;
  }
  const from = state.view === 'month' ? T.startOfMonth(state.date) : T.startOfWeek(state.date);
  const to = state.view === 'month' ? T.endOfMonth(state.date) : T.addDays(from, 6);
  const n = visibleBetween(from, to).length;
  announce(`${plural(n, 'event')} ${state.view === 'month' ? 'in ' + T.formatMonthYear(state.date) : 'this week'} match your filters.`);
}

/* The short text on each filter button: "All", one name, or "3 picked". */
function filterSummary(group) {
  const selected = state.filters[group];
  if (!selected.size) return 'All';
  const names = [];
  if (group === 'body') {
    for (const top of CATEGORIES) {
      const leaves = leavesOf(top);
      const picked = leaves.filter(id => selected.has(id));
      if (!picked.length) continue;
      if (picked.length === leaves.length) names.push(top.name);
      else for (const id of picked) names.push(`${top.name}: ${categoryInfo(id).name}`);
    }
  } else if (group === 'campus') {
    for (const c of CAMPUSES) if (selected.has(c.id)) names.push(c.name);
  } else {
    for (const t of TYPE_OPTIONS) if (selected.has(t.id)) names.push(t.name);
  }
  return names.length === 1 ? names[0] : `${names.length} picked`;
}

function updateFilters() {
  for (const g of filterGroups) {
    const selected = state.filters[g.id];
    for (const input of g.pop.querySelectorAll('input[type="checkbox"]')) {
      const kind = input.dataset.kind;
      let checked = false;
      let mixed = false;
      if (kind === 'all') {
        checked = selected.size === 0;
      } else if (kind === 'top') {
        const leaves = leavesOf(CATEGORIES.find(c => c.id === input.value));
        const n = leaves.filter(id => selected.has(id)).length;
        checked = n === leaves.length;
        mixed = n > 0 && n < leaves.length;
      } else {
        checked = selected.has(input.value);
      }
      input.checked = checked;
      input.indeterminate = mixed;
      input.closest('.cal-option').classList.toggle('is-checked', checked || mixed);
    }
    for (const sub of g.pop.querySelectorAll('.cal-sub')) {
      const leaves = leavesOf(CATEGORIES.find(c => c.id === sub.dataset.parent));
      sub.hidden = !leaves.some(id => selected.has(id));
    }
    g.value.textContent = filterSummary(g.id);
    g.button.toggleAttribute('data-active', selected.size > 0);
  }
  els.clear.hidden = !hasFilters();
}


/* ==========================================================================
   4. MONTH AND WEEK VIEWS
   ========================================================================== */

function render() {
  if (!els.main) return;
  renderToolbar();
  const showPanel = Boolean(state.day) && state.view !== 'upcoming';
  els.body.classList.toggle('has-panel', showPanel);
  if (loadError) {
    els.main.replaceChildren(h('div', { class: 'cal-message', role: 'alert' },
      h('p', {}, 'The calendar couldn’t load right now. Refresh the page to try again.')));
  } else if (state.view === 'month') {
    renderMonth();
  } else if (state.view === 'week') {
    renderWeek();
  } else {
    renderUpcoming();
  }
  renderPanel();
}

function countsByBody(occurrences) {
  const out = [];
  for (const top of CATEGORIES) {
    const mine = occurrences.filter(o => {
      const info = categoryInfo(o.category);
      return info && info.top.id === top.id;
    });
    if (!mine.length) continue;
    const cancelled = mine.filter(o => o.cancelled).length;
    out.push({ top, active: mine.length - cancelled, cancelled });
  }
  return out;
}

function dayLabel(date, counts, isToday) {
  const parts = counts.map(c => {
    const active = c.active ? plural(c.active, 'event') : '';
    const cancelled = c.cancelled ? `${c.cancelled} cancelled` : '';
    return `${c.top.name}, ${[active, cancelled].filter(Boolean).join(' and ')}`;
  });
  return `${T.formatDateLong(date)}${isToday ? ', today' : ''}: ${parts.length ? parts.join('; ') : 'no events'}`;
}

function countLine(c) {
  const cancelledOnly = c.active === 0;
  return h('span', { class: 'cal-count' + (cancelledOnly ? ' is-cancelled' : ''), style: { '--c': c.top.color } },
    h('span', { class: 'cal-dot' }),
    h('span', { class: 'full' }, cancelledOnly ? `${c.top.name}: cancelled` : `${c.top.name}: ${plural(c.active, 'event')}`),
    h('span', { class: 'mid' },
      h('span', { class: 'mid-name' }, c.top.name),
      cancelledOnly ? null : h('span', { class: 'mid-num' }, String(c.active))),
    h('span', { class: 'short' }, cancelledOnly ? c.top.short : `${c.top.short} ${c.active}`));
}

function dayButton(date, occurrences, opts) {
  const counts = countsByBody(occurrences);
  const isToday = date === today();
  const selected = state.day === date;
  const classes = ['cal-day'];
  if (opts.outside) classes.push('is-outside');
  if (isToday) classes.push('is-today');
  if (selected) classes.push('is-selected');
  if (!occurrences.length) classes.push('is-empty');
  const { d } = T.dateParts(date);
  // Visitors can't open empty days; admins can (to add events).
  const clickable = occurrences.length > 0 || Boolean(hooks.dayActions);

  const button = h('button', {
    type: 'button',
    class: classes.join(' '),
    'data-date': date,
    tabindex: opts.focus ? '0' : '-1',
    'aria-label': dayLabel(date, counts, isToday),
    'aria-disabled': clickable ? null : 'true',
    'aria-expanded': clickable ? String(selected) : null,
    'aria-controls': clickable ? 'calPanel' : null,
    onclick: () => openDay(date)
  },
  opts.week
    ? h('span', { class: 'cal-num cal-num-week' }, h('span', { class: 'cal-wd' }, T.DAY_SHORT[T.weekday(date)]), ' ', String(d))
    : h('span', { class: 'cal-num' }, String(d)),
  counts.length ? h('span', { class: 'cal-counts' }, counts.map(countLine)) : null,
  opts.week && occurrences.length ? weekEventList(occurrences) : null);
  return button;
}

function weekEventList(occurrences) {
  const shown = occurrences.slice(0, 4);
  return h('span', { class: 'cal-week-list' },
    shown.map(o => h('span', { class: 'cal-week-item' + (o.cancelled ? ' is-cancelled' : ''), style: { '--c': categoryInfo(o.category).top.color } },
      h('span', { class: 'cal-week-time' }, shortTime(o)),
      h('span', { class: 'cal-week-title' }, breakable(o.title)))),
    occurrences.length > shown.length ? h('span', { class: 'cal-week-more' }, `+${occurrences.length - shown.length} more`) : null);
}

function pickFocus(from, to, preferred) {
  for (const d of [state.focusDate, state.day, today(), preferred]) {
    if (d && d >= from && d <= to) return d;
  }
  return from;
}

function renderMonth() {
  const first = T.startOfMonth(state.date);
  const last = T.endOfMonth(state.date);
  const gridStart = T.startOfWeek(first);
  const gridEnd = T.addDays(T.startOfWeek(last), 6);
  const byDay = groupByDay(visibleBetween(gridStart, gridEnd), gridStart, gridEnd);
  const focus = pickFocus(first, last, first);

  const grid = h('div', { class: 'cal-month', role: 'grid', 'aria-labelledby': 'calTitle' },
    h('div', { class: 'cal-row cal-head', role: 'row' },
      T.DAY_SHORT.map((name, i) => h('div', { class: 'cal-colhead', role: 'columnheader', 'aria-label': T.DAY_NAMES[i] }, name))));

  for (let ws = gridStart; ws <= gridEnd; ws = T.addDays(ws, 7)) {
    const row = h('div', { class: 'cal-row', role: 'row' });
    for (let i = 0; i < 7; i++) {
      const date = T.addDays(ws, i);
      row.append(h('div', { class: 'cal-cell', role: 'gridcell' },
        dayButton(date, byDay.get(date) || [], { outside: date < first || date > last, focus: date === focus })));
    }
    grid.append(row);
  }
  grid.addEventListener('keydown', gridKeys);

  const legend = h('p', { class: 'cal-legend', 'aria-hidden': 'true' },
    CATEGORIES.map(c => h('span', {}, h('span', { class: 'cal-dot', style: { '--c': c.color } }), `${c.short} = ${c.name}`)));

  els.main.replaceChildren(...[grid, legend, loaded ? emptyNote(byDay.size === 0, 'month') : loadingNote()].filter(Boolean));
}

function renderWeek() {
  const ws = T.startOfWeek(state.date);
  const we = T.addDays(ws, 6);
  const byDay = groupByDay(visibleBetween(ws, we), ws, we);
  const focus = pickFocus(ws, we, ws);
  const row = h('div', { class: 'cal-row', role: 'row' });
  for (let i = 0; i < 7; i++) {
    const date = T.addDays(ws, i);
    row.append(h('div', { class: 'cal-cell', role: 'gridcell' },
      dayButton(date, byDay.get(date) || [], { week: true, focus: date === focus })));
  }
  const grid = h('div', { class: 'cal-month cal-weekgrid', role: 'grid', 'aria-labelledby': 'calTitle' }, row);
  grid.addEventListener('keydown', gridKeys);
  els.main.replaceChildren(...[grid, loaded ? emptyNote(byDay.size === 0, 'week') : loadingNote()].filter(Boolean));
}

function loadingNote() {
  return h('p', { class: 'cal-note' }, 'Loading events…');
}

function emptyNote(empty, period) {
  if (!empty) return null;
  const filtered = hasFilters();
  return h('p', { class: 'cal-note' },
    filtered ? `No events this ${period} match your filters. ` : `No events are posted for this ${period}. `,
    filtered ? h('button', { type: 'button', class: 'cal-linkbtn', onclick: clearFilters }, 'Clear filters') : null);
}

/* Arrow keys move between days; Page Up / Page Down change months. */
function gridKeys(e) {
  const button = e.target.closest('button[data-date]');
  if (!button) return;
  const date = button.dataset.date;
  const moves = {
    ArrowLeft: () => T.addDays(date, -1),
    ArrowRight: () => T.addDays(date, 1),
    ArrowUp: () => T.addDays(date, -7),
    ArrowDown: () => T.addDays(date, 7),
    Home: () => T.startOfWeek(date),
    End: () => T.addDays(T.startOfWeek(date), 6),
    PageUp: () => T.addMonths(date, -1),
    PageDown: () => T.addMonths(date, 1)
  };
  if (!moves[e.key]) return;
  e.preventDefault();
  focusDay(moves[e.key]());
}

function focusDay(date) {
  state.focusDate = date;
  let target = els.main.querySelector(`button[data-date="${date}"]`);
  const inView = target && !(state.view === 'month' && target.classList.contains('is-outside'));
  if (!inView) {
    state.date = date;
    writeUrl(false);
    render();
    announce(els.title.textContent);
    target = els.main.querySelector(`button[data-date="${date}"]`);
  }
  if (!target) return;
  for (const b of els.main.querySelectorAll('button[data-date]')) b.tabIndex = -1;
  target.tabIndex = 0;
  target.focus();
}


/* ==========================================================================
   5. UPCOMING VIEW
   ========================================================================== */

function upcomingList() {
  const now = T.nowEastern();
  const stamp = `${now.date}T${now.time}`;
  return visibleBetween(now.date, T.addDays(now.date, 730)).filter(o => o.end > stamp);
}

function renderUpcoming() {
  if (upObserver) upObserver.disconnect();
  if (!loaded) {
    els.main.replaceChildren(loadingNote());
    return;
  }
  const all = upcomingList();
  const size = SETTINGS.upcomingPageSize;
  if (state.event) {
    const index = all.findIndex(o => o.key === state.event);
    if (index >= state.upCount) state.upCount = Math.ceil((index + 1) / size) * size;
  }
  if (!all.length) {
    const filtered = hasFilters();
    els.main.replaceChildren(h('div', { class: 'cal-message' },
      filtered
        ? h('p', {}, 'No upcoming events match your filters. ',
          h('button', { type: 'button', class: 'cal-linkbtn', onclick: clearFilters }, 'Clear filters'))
        : h('p', {}, 'No upcoming events have been posted yet. Check back soon, or subscribe to get new events automatically.')));
    return;
  }

  const shown = all.slice(0, state.upCount);
  const now = today();
  const thisYear = now.slice(0, 4);
  const list = h('div', { class: 'cal-upcoming' });
  let currentDate = null;
  let ul = null;
  for (const o of shown) {
    const date = o.date < now ? now : o.date;
    if (date !== currentDate) {
      currentDate = date;
      list.append(h('h3', { class: 'cal-up-date' }, T.formatDateLong(date, date.slice(0, 4) !== thisYear)));
      ul = h('ul', { class: 'cal-up-list' });
      list.append(ul);
    }
    ul.append(upcomingItem(o));
  }

  if (shown.length < all.length) {
    const sentinel = h('div', { class: 'cal-sentinel', 'aria-hidden': 'true' });
    list.append(h('div', { class: 'cal-up-more' },
      h('button', { type: 'button', class: 'btn sm', onclick: () => loadMore(true) }, 'Show more events'),
      sentinel));
    if ('IntersectionObserver' in window) {
      upObserver = new IntersectionObserver(entries => {
        if (entries.some(en => en.isIntersecting)) loadMore(false);
      }, { rootMargin: '300px' });
      upObserver.observe(sentinel);
    }
  }
  els.main.replaceChildren(list);
}

function upcomingItem(o) {
  const info = categoryInfo(o.category);
  const id = 'up-' + o.key.replace(/[^a-zA-Z0-9-]/g, '-');
  const open = state.event === o.key;
  const where = whereText(o);
  return h('li', { class: 'cal-up-item' + (o.cancelled ? ' is-cancelled' : ''), 'data-key': o.key, style: { '--c': info.top.color, '--ct': info.top.text } },
    h('button', {
      type: 'button', class: 'cal-up-btn', 'aria-expanded': String(open), 'aria-controls': id,
      'aria-label': spokenSummary(o), onclick: () => toggleUpcoming(o.key)
    },
    h('span', { class: 'cal-up-time' }, shortTime(o)),
    h('span', { class: 'cal-up-main' },
      h('span', { class: 'cal-tag' }, info.tag), ' ',
      h('span', { class: 'cal-up-title' }, breakable(o.title)),
      o.cancelled ? h('span', { class: 'cal-badge' }, 'Cancelled') : null),
    where ? h('span', { class: 'cal-up-where' }, breakable(where)) : null,
    icon('down', 'cal-ico cal-up-caret')),
    h('div', { class: 'cal-up-detail', id, hidden: !open }, open ? eventDetails(o) : null));
}

function toggleUpcoming(key) {
  const opening = state.event !== key;
  for (const li of els.main.querySelectorAll('.cal-up-item')) {
    const btn = li.querySelector('.cal-up-btn');
    const detail = li.querySelector('.cal-up-detail');
    const isThis = li.dataset.key === key && opening;
    btn.setAttribute('aria-expanded', String(isThis));
    detail.hidden = !isThis;
    if (isThis) detail.replaceChildren(eventDetails(findOccurrence(events, key)));
    else if (detail.firstChild) detail.replaceChildren();
  }
  state.event = opening ? key : null;
  writeUrl(false);
}

function loadMore(fromButton) {
  const before = state.upCount;
  state.upCount += SETTINGS.upcomingPageSize;
  renderUpcoming();
  const items = els.main.querySelectorAll('.cal-up-item');
  const added = Math.max(0, items.length - before);
  if (added) announce(`${plural(added, 'more event')} loaded.`);
  if (fromButton && items[before]) items[before].querySelector('.cal-up-btn').focus();
}


/* ==========================================================================
   6. DAY PANEL AND EVENT DETAILS
   ========================================================================== */

function shortTime(o) {
  if (o.allDay) return o.endDate > o.date ? `Through ${T.formatMonthDay(o.endDate)}` : 'All day';
  if (lastDay(o) > o.date) return `${T.formatTime(o.startTime)} – ${T.formatMonthDay(o.endDate)}`;
  return T.formatTimeRange(o.startTime, o.endTime);
}

function whenText(o) {
  const parts = [];
  if (o.allDay) {
    parts.push(o.endDate > o.date ? `${T.formatDateShort(o.date)} – ${T.formatDateShort(o.endDate)}` : T.formatDateShort(o.date));
    parts.push('All day');
  } else if (lastDay(o) > o.date) {
    parts.push(`${T.formatDateShort(o.date)}, ${T.formatTime(o.startTime)} – ${T.formatDateShort(o.endDate)}, ${T.formatTime(o.endTime)} ${TIME_ZONE_LABEL}`);
  } else {
    parts.push(T.formatDateShort(o.date));
    parts.push(`${T.formatTimeRange(o.startTime, o.endTime)} ${TIME_ZONE_LABEL}`);
  }
  if (o.repeating) parts.push(describeRepeat(o.event));
  return parts.join(' · ');
}

function whereText(o) {
  const place = o.location || (o.online ? 'Online' : '');
  const campus = o.campus && o.campus !== 'all' ? campusName(o.campus) : '';
  return [campus, place].filter(Boolean).join(' · ');
}

/* One sentence a screen reader can read in full. */
function spokenSummary(o) {
  const info = categoryInfo(o.category);
  const when = o.allDay
    ? (o.endDate > o.date ? `${T.formatDateLong(o.date)} through ${T.formatDateLong(o.endDate)}, all day` : `${T.formatDateLong(o.date)}, all day`)
    : lastDay(o) > o.date
      ? `${T.formatDateLong(o.date)}, ${T.formatTime(o.startTime)}, to ${T.formatDateLong(o.endDate)}, ${T.formatTime(o.endTime)} Eastern`
      : `${T.formatDateLong(o.date)}, ${T.formatTimeRangeSpoken(o.startTime, o.endTime)} Eastern`;
  const where = whereText(o).replace(/ · /g, ', ');
  return [
    `${info.tag.replace(/ · /g, ', ')}: ${o.title}.`,
    o.cancelled ? 'Cancelled.' : '',
    `${when}.`,
    where ? `${where}.` : '',
    o.repeating ? `${describeRepeat(o.event)}.` : ''
  ].filter(Boolean).join(' ');
}

function openDay(date) {
  if (!hooks.dayActions && !visibleBetween(date, date).length) return;
  state.day = date;
  state.event = null;
  state.focusDate = date;
  writeUrl(true);
  render();
  focusPanel();
}

function closePanel() {
  const date = state.day;
  state.day = null;
  state.event = null;
  writeUrl(true);
  render();
  const target = els.main.querySelector(`button[data-date="${date}"]`);
  if (target) focusDay(date);
}

function openEvent(key) {
  state.event = key;
  writeUrl(true);
  renderPanel();
  focusPanel();
}

function backToDay() {
  const key = state.event;
  state.event = null;
  writeUrl(true);
  renderPanel();
  const block = els.panel.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (block) block.focus();
  else focusPanel();
}

function focusPanel() {
  const heading = document.getElementById('calPanelTitle');
  if (!heading) return;
  heading.focus({ preventScroll: true });
  // On narrow screens the panel sits below the calendar: bring it into view.
  if (window.matchMedia('(max-width: 1100px)').matches) {
    els.panel.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
  }
}

function renderPanel() {
  const show = Boolean(state.day) && state.view !== 'upcoming';
  els.panel.hidden = !show;
  if (!show) {
    els.panel.replaceChildren();
    return;
  }
  if (state.event) {
    const o = findOccurrence(events, state.event);
    if (o) {
      renderDetailPanel(o);
      return;
    }
    if (loaded && !adminLoading) {
      state.event = null;
      writeUrl(false);
    }
  }
  renderDayPanel(state.day);
}

function panelHead(titleNode, closeLabel, onClose) {
  return h('div', { class: 'cal-panel-head' },
    titleNode,
    h('button', { type: 'button', class: 'cal-x', 'aria-label': closeLabel, onclick: onClose }, icon('close')));
}

function renderDayPanel(day) {
  const occurrences = visibleBetween(day, day);
  const head = panelHead(
    h('h2', { class: 'cal-panel-title', id: 'calPanelTitle', tabindex: '-1' }, T.formatDateLong(day)),
    `Close ${T.formatDateLong(day)}`, closePanel);
  const body = h('div', { class: 'cal-panel-body' });
  if (hooks.dayActions) hooks.dayActions(day, body);

  const allDay = occurrences.filter(o => o.allDay);
  const timed = occurrences.filter(o => !o.allDay);

  if (!occurrences.length) {
    body.append(h('p', { class: 'cal-note' }, !loaded ? 'Loading events…'
      : hooks.dayActions ? 'No events on this day yet.' : 'No events match your filters on this day.'));
  }
  if (allDay.length) {
    body.append(h('div', { class: 'cal-allday' },
      h('p', { class: 'cal-allday-label' }, 'All day'),
      allDay.map(o => blockButton(o, {}))));
  }
  let firstTop = null;
  if (timed.length) {
    const items = timed.map(o => ({
      o,
      s: o.date < day ? 0 : T.minutesOf(o.startTime),
      e: o.endDate > day ? 1440 : T.minutesOf(o.endTime)
    }));
    let startHour = SETTINGS.panelStartHour;
    let endHour = SETTINGS.panelEndHour;
    for (const it of items) {
      startHour = Math.min(startHour, Math.floor(it.s / 60));
      endHour = Math.max(endHour, Math.ceil(it.e / 60));
    }
    layoutColumns(items);

    const timeline = h('div', { class: 'cal-timeline', style: { height: `${(endHour - startHour) * PX_PER_HOUR}px` } });
    for (let hour = startHour; hour <= endHour; hour++) {
      timeline.append(h('div', { class: 'cal-hour', style: { top: `${(hour - startHour) * PX_PER_HOUR}px` }, 'aria-hidden': 'true' },
        h('span', {}, T.formatTime(`${String(hour % 24).padStart(2, '0')}:00`))));
    }
    for (const it of items) {
      const top = (it.s - startHour * 60) / 60 * PX_PER_HOUR;
      const height = Math.max((it.e - it.s) / 60 * PX_PER_HOUR, 30);
      if (firstTop === null || top < firstTop) firstTop = top;
      timeline.append(blockButton(it.o, {
        top: `${top}px`,
        height: `${height - 2}px`,
        left: `calc(${(it.col / it.cols) * 100}% + 2px)`,
        width: `calc(${100 / it.cols}% - 4px)`
      }));
    }
    body.append(h('div', { class: 'cal-timeline-wrap' }, timeline));
  }

  els.panel.replaceChildren(head, body);
  if (firstTop !== null) {
    const wrap = body.querySelector('.cal-timeline-wrap');
    body.scrollTop = Math.max(0, wrap.offsetTop + firstTop - 16);
  }
}

/* Overlapping events sit side by side. */
function layoutColumns(items) {
  items.sort((a, b) => a.s - b.s || b.e - a.e);
  let cluster = [];
  let columns = [];
  let clusterEnd = -1;
  const finish = () => {
    for (const it of cluster) it.cols = columns.length;
    cluster = [];
    columns = [];
  };
  for (const it of items) {
    if (it.s >= clusterEnd) {
      finish();
      clusterEnd = -1;
    }
    let col = columns.findIndex(end => end <= it.s);
    if (col === -1) {
      col = columns.length;
      columns.push(it.e);
    } else {
      columns[col] = it.e;
    }
    it.col = col;
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.e);
  }
  finish();
}

function blockButton(o, position) {
  const info = categoryInfo(o.category);
  return h('button', {
    type: 'button',
    class: 'cal-block' + (o.cancelled ? ' is-cancelled' : '') + (position.top ? '' : ' is-static'),
    'data-key': o.key,
    style: { ...position, '--c': info.top.color, '--ct': info.top.text },
    'aria-label': spokenSummary(o),
    onclick: () => openEvent(o.key)
  },
  h('span', { class: 'cal-block-title' }, breakable(o.title)),
  h('span', { class: 'cal-block-meta' }, (o.cancelled ? 'Cancelled · ' : '') + shortTime(o)));
}

function renderDetailPanel(o) {
  const head = panelHead(
    h('p', { class: 'cal-panel-kicker' }, T.formatDateLong(state.day)),
    `Back to ${T.formatDateLong(state.day)}`, backToDay);
  const body = h('div', { class: 'cal-panel-body' }, eventDetails(o, { heading: 'h2', headingId: 'calPanelTitle' }));
  els.panel.replaceChildren(head, body);
}

/* The full event block. Fields that are empty never appear. */
function eventDetails(o, { heading = 'h4', headingId = null } = {}) {
  const info = categoryInfo(o.category);
  const article = h('article', {
    class: 'cal-event' + (o.cancelled ? ' is-cancelled' : ''),
    style: { '--c': info.top.color, '--ct': info.top.text }
  });
  if (o.cancelled) {
    article.append(h('p', { class: 'cal-ev-cancel' }, h('strong', {}, 'Cancelled'), o.note ? `: ${breakable(o.note)}` : ''));
  }
  article.append(h(heading, { class: 'cal-ev-title', id: headingId, tabindex: headingId ? '-1' : null },
    h('span', { class: 'cal-tag' }, info.tag), ' ',
    h('span', { class: 'cal-ev-name' }, breakable(o.title))));
  article.append(h('p', { class: 'cal-ev-when' }, whenText(o)));
  const where = whereText(o);
  if (where) article.append(h('p', { class: 'cal-ev-where' }, breakable(where)));
  if (o.online) article.append(h('p', { class: 'cal-ev-online' }, h('a', { href: o.online }, 'Join online')));
  if (o.note && !o.cancelled) article.append(h('p', { class: 'cal-ev-note' }, breakable(o.note)));
  if (o.description) article.append(h('p', { class: 'cal-ev-desc' }, breakable(o.description)));
  if (o.links && o.links.length) {
    article.append(h('p', { class: 'cal-ev-links' },
      joinNodes(o.links.map(l => h('a', { href: l.url }, breakable(linkLabel(l)))), ' · ')));
  }
  const copyBtn = h('button', { type: 'button', class: 'cal-linkbtn' }, 'Copy link');
  copyBtn.addEventListener('click', () => copyLink(o, copyBtn));
  article.append(h('p', { class: 'cal-ev-actions' },
    h('button', { type: 'button', class: 'cal-linkbtn', onclick: () => downloadIcs(o) }, 'Add to calendar'),
    ' · ', copyBtn));
  if (hooks.eventActions) hooks.eventActions(o, article);
  return article;
}


/* ==========================================================================
   7. ADD TO CALENDAR, COPY LINK, SUBSCRIBE
   ========================================================================== */

function eventUrl(o) {
  return `${location.origin}${location.pathname}?event=${encodeURIComponent(o.key).replace(/%40/g, '@')}`;
}

function fileSlug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'event';
}

function downloadIcs(o) {
  const text = buildIcs([o], { name: 'PSG event', pageUrlFor: () => eventUrl(o) });
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = h('a', { href: url, download: `${fileSlug(o.title)}-${o.date}.ics`, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  announce('Calendar file downloaded. Open it to add the event to your calendar.');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    window.prompt('Copy this link:', text);
    return false;
  }
}

async function copyLink(o, button) {
  if (await copyText(eventUrl(o))) {
    button.textContent = 'Link copied';
    announce('Link copied.');
    window.setTimeout(() => { button.textContent = 'Copy link'; }, 2500);
  }
}

let subscribeDialog = null;

function openSubscribe() {
  if (!subscribeDialog) {
    const feeds = [{ file: 'feeds/all.ics', name: 'All PSG events' },
      ...CATEGORIES.map(c => ({ file: `feeds/${c.id}.ics`, name: `${c.name} only` }))];
    subscribeDialog = h('dialog', { class: 'cal-dialog', 'aria-labelledby': 'calSubTitle' },
      h('div', { class: 'cal-dialog-inner' },
        h('div', { class: 'cal-dialog-head' },
          h('h2', { id: 'calSubTitle' }, 'Subscribe to the PSG calendar'),
          h('button', { type: 'button', class: 'cal-x', 'aria-label': 'Close', onclick: () => subscribeDialog.close() }, icon('close'))),
        h('p', {}, 'Subscribing adds PSG events to your own calendar app and keeps them up to date. Calendar apps check for changes every few hours, so a last-minute change can take a while to reach your phone. This page is always current.'),
        feeds.map(feed => {
          const url = new URL(feed.file, location.href).href;
          const webcal = url.replace(/^https?:/, 'webcal:');
          const copy = h('button', { type: 'button', class: 'cal-linkbtn' }, 'Copy link');
          copy.addEventListener('click', async () => {
            if (await copyText(url)) {
              copy.textContent = 'Link copied';
              window.setTimeout(() => { copy.textContent = 'Copy link'; }, 2500);
            }
          });
          return h('div', { class: 'cal-feed' },
            h('h3', {}, feed.name),
            h('p', { class: 'cal-feed-actions' },
              h('a', { class: 'cal-pillbtn', href: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}` }, 'Google Calendar'),
              h('a', { class: 'cal-pillbtn', href: webcal }, 'Apple or Outlook'),
              copy));
        })));
    document.body.append(subscribeDialog);
  }
  subscribeDialog.showModal();
}


/* ==========================================================================
   8. ADMIN MODE HAND-OFF
   ========================================================================== */

const api = {
  get raw() { return rawData; },
  get events() { return events; },
  state,
  hooks,
  isLocal,
  sampleMode,
  /* Admin mode's copy (straight from GitHub) always wins. */
  setData(data) {
    adminOwnsData = true;
    adminLoading = false;
    setData(data);
  },
  render,
  announce,
  today,
  eventsUrl,
  openDay,
  openEvent,
  adminSlot: () => els.adminSlot,
  sessionKey: ADMIN_SESSION_KEY,
  writeUrl
};

let adminModule = null;
async function loadAdmin() {
  if (!adminModule) adminModule = await import('./admin.js');
  return adminModule;
}

function adminStartup() {
  const button = document.getElementById('calAdminBtn');
  if (button) {
    button.addEventListener('click', async () => {
      (await loadAdmin()).openSignIn(api);
    });
  }
  let resume = false;
  try { resume = Boolean(sessionStorage.getItem(ADMIN_SESSION_KEY)); } catch (e) { /* storage blocked */ }
  if (resume || /[#&]psg-auth/.test(location.hash)) {
    adminLoading = true;
    loadAdmin().then(m => m.resume(api))
      .catch(e => console.error('Calendar: admin mode failed to load.', e))
      .finally(() => {
        if (adminLoading) {
          adminLoading = false;
          resolveEventLink();
          render();
        }
      });
  }
}


/* ---------- start ---------- */

if (root) {
  readUrl();
  buildShell();
  render();
  loadEvents();
  adminStartup();
  window.addEventListener('popstate', () => {
    readUrl();
    resolveEventLink();
    render();
  });
  const subscribe = document.getElementById('calSubscribe');
  if (subscribe) subscribe.addEventListener('click', openSubscribe);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !state.day || state.view === 'upcoming') return;
    if (document.querySelector('dialog[open]')) return;
    if (!els.panel.contains(document.activeElement) && !els.main.contains(document.activeElement)) return;
    if (state.event) backToDay();
    else closePanel();
  });
}
