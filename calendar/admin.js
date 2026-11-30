/* ==========================================================================
   PSG CALENDAR - admin.js
   Admin mode. Loaded only after someone clicks "PSG admins: sign in to
   edit" (or comes back to the page while still signed in).

   1. Where events are saved (GitHub, or this browser in local test mode)
   2. Signing in and out
   3. Admin bar and buttons added to the calendar
   4. Saving, Undo and messages
   5. Add / edit form
   6. Cancel, restore and delete
   7. Small dialogs (this date / this and future / all dates)

   Visitors never load this file. Security comes from GitHub: only accounts
   with write access to the repository can save.
   ========================================================================== */

import { SETTINGS, CATEGORIES, CAMPUSES, LINK_TYPES } from './config.js';
import * as T from './time.js';
import { findOccurrence, isRepeating } from './recurrence.js';
import { validateEvent, validateData } from './validate.js';
import { categoryInfo, linkType } from './catalog.js';
import {
  clone, occurrenceValues, changedFields, seriesOnlyFields, editOneDate, editAllDates,
  editFutureDates, cancelDates, deleteDates, pruneOrphans, makeId
} from './series.js';
import { serializeData } from './serialize.js';
import { GitHubStore } from './github-store.js';
import { h, icon, breakable } from './dom.js';

let api = null;            // the public calendar (calendar.js)
let store = null;          // GitHubStore or LocalStore
let current = null;        // { data, version }
let userName = '';
let lastSave = null;       // { before, message } for Undo
let busy = false;

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}


/* ==========================================================================
   1. WHERE EVENTS ARE SAVED
   ========================================================================== */

/* Local test mode: saves to this browser only. Works only on localhost. */
class LocalStore {
  constructor(url) {
    this.url = url;
    this.key = `psg-calendar-test:${url}`;
    this.local = true;
  }

  version() {
    try { return localStorage.getItem(`${this.key}:v`) || '1'; } catch (e) { return '1'; }
  }

  write(text, version) {
    try {
      localStorage.setItem(this.key, text);
      localStorage.setItem(`${this.key}:v`, String(version));
    } catch (e) { /* storage full or blocked: changes last until reload */ }
  }

  async load() {
    let text = null;
    try { text = localStorage.getItem(this.key); } catch (e) { /* blocked */ }
    if (!text) {
      const res = await fetch(this.url, { cache: 'no-cache' });
      text = await res.text();
      this.write(text, 1);
    }
    return { data: JSON.parse(text), version: this.version() };
  }

  async save(data, message, version) {
    if (version !== this.version()) {
      const error = new Error('The test data changed in another tab.');
      error.conflict = true;
      throw error;
    }
    const next = Number(this.version()) + 1;
    this.write(serializeData(data), next);
    console.info(`Calendar (local test save): ${message}`);
    return { version: String(next) };
  }

  reset() {
    try {
      localStorage.removeItem(this.key);
      localStorage.removeItem(`${this.key}:v`);
    } catch (e) { /* blocked */ }
  }
}


/* ==========================================================================
   2. SIGNING IN AND OUT
   ========================================================================== */

function readSession() {
  try { return JSON.parse(sessionStorage.getItem(api.sessionKey) || 'null'); } catch (e) { return null; }
}

function saveSession(session) {
  try { sessionStorage.setItem(api.sessionKey, JSON.stringify(session)); } catch (e) { /* blocked */ }
}

function clearSession() {
  try { sessionStorage.removeItem(api.sessionKey); } catch (e) { /* blocked */ }
}

/* Called by calendar.js when the page loads with a saved session, or when
   the sign-in service sends someone back with #psg-auth=TOKEN. */
export async function resume(calendarApi) {
  api = calendarApi;
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.has('psg-auth') || hash.has('psg-auth-error')) {
    const token = hash.get('psg-auth');
    history.replaceState(null, '', location.pathname + location.search);
    if (!token) {
      showSignIn(`GitHub sign-in didn’t finish (${hash.get('psg-auth-error') || 'unknown error'}). Try again.`);
      return;
    }
    saveSession({ mode: 'github', token });
  }
  const session = readSession();
  if (!session) return;
  api.adminSlot().replaceChildren(h('div', { class: 'cal-adminbar', role: 'status' },
    h('p', {}, h('strong', {}, 'Admin mode. '),
      session.mode === 'local' ? 'Loading your test events…' : 'Loading the latest events from GitHub…')));
  try {
    await start(session);
  } catch (e) {
    api.adminSlot().replaceChildren();
    clearSession();
    showSignIn(e.message);
  }
}

/* Called when someone clicks "PSG admins: sign in to edit". */
export function openSignIn(calendarApi) {
  api = calendarApi;
  if (store) {
    toast(`Already signed in as ${userName}.`);
    return;
  }
  showSignIn();
}

async function start(session) {
  if (session.mode === 'local') {
    if (!api.isLocal) throw new Error('Local test mode only works on your own computer.');
    store = new LocalStore(api.eventsUrl());
    userName = 'local test mode';
  } else {
    // On your own computer, ?branch=NAME saves to another branch for testing.
    const target = { ...SETTINGS.github };
    const testBranch = api.isLocal ? new URLSearchParams(location.search).get('branch') : null;
    if (testBranch) target.branch = testBranch;
    store = new GitHubStore(session.token, target);
    userName = await store.checkAccess();
  }
  current = await store.load();
  installHooks();
  api.setData(current.data);
  renderAdminBar();
}

function authServiceLink() {
  const base = SETTINGS.authServiceUrl.replace(/\/+$/, '');
  return `${base}/auth?return=${encodeURIComponent(location.href.split('#')[0])}`;
}

function showSignIn(message) {
  const status = h('p', { class: 'cal-summary', role: 'alert', hidden: !message }, message || '');
  const tokenInput = h('input', { type: 'password', id: 'calToken', autocomplete: 'off', spellcheck: 'false' });
  const submit = h('button', { type: 'submit', class: 'cal-pillbtn' }, 'Sign in');
  const tokenForm = h('form', { class: 'cal-form' },
    h('div', { class: 'cal-field full' },
      h('label', { for: 'calToken' }, 'GitHub token'),
      tokenInput,
      h('p', { class: 'cal-help' },
        'On GitHub, open Settings → Developer settings → Personal access tokens and create a token that can change this repository’s contents. Paste it here. It’s kept only until you close this tab.')),
    h('div', { class: 'cal-field full' }, h('div', {}, submit)));

  const choices = [];
  if (SETTINGS.authServiceUrl) {
    choices.push(h('p', {}, h('a', { class: 'cal-pillbtn', href: authServiceLink() }, 'Sign in with GitHub')));
  } else {
    choices.push(h('p', { class: 'cal-help' },
      'One-click GitHub sign-in isn’t set up yet (docs/calendar.md explains how). Until then, sign in with a GitHub token.'));
  }
  choices.push(h('details', { open: !SETTINGS.authServiceUrl },
    h('summary', {}, 'Sign in with a GitHub token'), tokenForm));

  let localButton = null;
  if (api.isLocal) {
    localButton = h('button', { type: 'button', class: 'cal-pillbtn secondary' }, 'Use local test mode');
    choices.push(h('div', { class: 'cal-feed' },
      h('h3', {}, 'Testing on your own computer?'),
      h('p', { class: 'cal-help' }, 'Local test mode saves changes in this browser only. Nothing reaches GitHub or the live site.'),
      h('p', {}, localButton)));
  }

  const { dialog, close } = openDialog({
    title: 'Sign in to edit the calendar',
    body: [
      h('p', {}, 'Calendar admins sign in with a GitHub account that has write access to the PSG website repository.'),
      status,
      ...choices
    ]
  });

  const attempt = async session => {
    status.hidden = true;
    submit.disabled = true;
    if (localButton) localButton.disabled = true;
    try {
      await start(session);
      saveSession(session);
      close();
      toast(store.local ? 'Local test mode is on.' : `Signed in as ${userName}.`);
    } catch (e) {
      store = null;
      status.textContent = e.message;
      status.hidden = false;
    } finally {
      submit.disabled = false;
      if (localButton) localButton.disabled = false;
    }
  };

  tokenForm.addEventListener('submit', e => {
    e.preventDefault();
    const token = tokenInput.value.trim();
    if (!token) {
      status.textContent = 'Paste a GitHub token first.';
      status.hidden = false;
      tokenInput.focus();
      return;
    }
    attempt({ mode: 'github', token });
  });
  if (localButton) localButton.addEventListener('click', () => attempt({ mode: 'local' }));
  const first = dialog.querySelector('a.cal-pillbtn, #calToken');
  if (first) first.focus();
}

function signOut() {
  clearSession();
  location.reload();
}


/* ==========================================================================
   3. ADMIN BAR AND BUTTONS ADDED TO THE CALENDAR
   ========================================================================== */

function rawEvent(id) {
  return current.data.events.find(e => e && e.id === id) || null;
}

function renderAdminBar() {
  const report = validateData(current.data);
  const problems = report.results.filter(r => r.errors.length && r.index >= 0);
  const where = store.local
    ? 'Local test mode: changes are saved only in this browser.'
    : store.branch !== SETTINGS.github.branch
      ? `Signed in as ${userName}. Testing: saves go to the “${store.branch}” branch on GitHub, not the live calendar. ` +
        'After you sign out, this page shows the copy of the events on this computer, which won’t have these saves until it’s updated from GitHub.'
      : `Signed in as ${userName}. Saving updates the calendar on GitHub right away; the public site shows changes after its next update.`;

  const bar = h('div', { class: 'cal-adminbar', role: 'region', 'aria-label': 'Admin mode' },
    h('p', {}, h('strong', {}, 'Admin mode. '), where),
    h('button', { type: 'button', class: 'cal-pillbtn', onclick: () => openEditor({ mode: 'create', date: api.state.day || api.today() }) },
      icon('plus'), 'Add event'),
    store.local ? h('button', { type: 'button', class: 'cal-pillbtn secondary', onclick: resetTestData }, 'Reset test data') : null,
    h('button', { type: 'button', class: 'cal-pillbtn secondary', onclick: signOut }, 'Sign out'),
    problems.length
      ? h('div', { class: 'cal-problems' },
        h('strong', {}, `${plural(problems.length, 'event')} ${problems.length === 1 ? 'has a problem and is' : 'have problems and are'} hidden from visitors:`),
        h('ul', {}, problems.map(r => h('li', {},
          `${breakable(r.title || r.id || 'Untitled event')}: ${r.errors[0].message} `,
          h('button', { type: 'button', class: 'cal-linkbtn', onclick: () => openEditor({ mode: 'event', id: r.id, index: r.index }) }, 'Fix')))))
      : null);
  api.adminSlot().replaceChildren(bar);
}

function resetTestData() {
  if (!window.confirm('Reset the test data? Your test changes will be lost.')) return;
  store.reset();
  location.reload();
}

function installHooks() {
  api.hooks.dayActions = (day, container) => {
    container.append(h('p', { class: 'cal-day-actions' },
      h('button', { type: 'button', class: 'cal-pillbtn secondary', onclick: () => openEditor({ mode: 'create', date: day }) },
        icon('plus'), `Add event on ${T.formatDateShort(day)}`)));
  };
  api.hooks.eventActions = (o, article) => {
    if (!rawEvent(o.eventId)) return;
    article.append(h('p', { class: 'cal-admin-actions' },
      h('button', { type: 'button', class: 'cal-pillbtn', onclick: () => openEditor({ mode: 'occurrence', key: o.key }) }, 'Edit'),
      o.cancelled
        ? h('button', { type: 'button', class: 'cal-pillbtn secondary', onclick: () => restoreFlow(o) }, 'Restore')
        : h('button', { type: 'button', class: 'cal-pillbtn secondary', onclick: () => cancelFlow(o) }, 'Cancel event'),
      h('button', { type: 'button', class: 'cal-pillbtn secondary', onclick: () => deleteFlow(o) }, 'Delete')));
  };
}


/* ==========================================================================
   4. SAVING, UNDO AND MESSAGES
   ========================================================================== */

/* mutation(data) returns the changed data. If someone else saved in the
   meantime, the latest file is loaded and the change is applied again. */
async function commit(mutation, message) {
  if (busy) return false;
  busy = true;
  toast('Saving…', { sticky: true });
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const before = clone(current.data);
      const next = mutation(clone(current.data));
      try {
        const res = await store.save(next, message, current.version);
        current = { data: JSON.parse(serializeData(next)), version: res.version };
        lastSave = { before, message };
        refresh();
        toast('Saved.', { undo: true });
        return true;
      } catch (e) {
        if (!e.conflict || attempt > 0) throw e;
        current = await store.load();
        refresh();
      }
    }
  } catch (e) {
    handleError(e);
  } finally {
    busy = false;
  }
  return false;
}

function refresh() {
  api.setData(current.data);
  renderAdminBar();
}

async function undo() {
  if (!lastSave || busy) return;
  const { before, message } = lastSave;
  lastSave = null;
  busy = true;
  toast('Undoing…', { sticky: true });
  try {
    const res = await store.save(before, `Undo: ${message.replace(/^Calendar: /, '')}`, current.version);
    current = { data: JSON.parse(serializeData(before)), version: res.version };
    refresh();
    toast('Change undone.');
  } catch (e) {
    if (e.conflict) toast('Couldn’t undo, because someone else changed the calendar in the meantime.', { error: true });
    else handleError(e);
  } finally {
    busy = false;
  }
}

function handleError(e) {
  console.error('Calendar admin:', e);
  if (e.status === 401) {
    clearSession();
    store = null;
    showSignIn(`${e.message} Your last change wasn’t saved.`);
    return;
  }
  toast(e.message || 'Something went wrong, and the change wasn’t saved.', { error: true });
}

let toastEl = null;
let toastTimer = null;

function hideToast() {
  if (toastEl) toastEl.hidden = true;
}

function toast(text, { undo: withUndo = false, error = false, sticky = false } = {}) {
  if (!toastEl) {
    toastEl = h('div', { class: 'cal-toast', 'aria-live': 'polite' });
    document.body.append(toastEl);
  }
  window.clearTimeout(toastTimer);
  toastEl.className = 'cal-toast' + (error ? ' is-error' : '');
  toastEl.setAttribute('role', error ? 'alert' : 'status');
  toastEl.replaceChildren(...[
    h('span', {}, text),
    withUndo ? h('button', { type: 'button', onclick: undo, 'aria-keyshortcuts': 'Control+Z' }, 'Undo') : null,
    sticky ? null : h('button', { type: 'button', class: 'plain', onclick: hideToast }, 'Dismiss')
  ].filter(Boolean));
  toastEl.hidden = false;
  if (!sticky && !error) toastTimer = window.setTimeout(hideToast, withUndo ? 10000 : 4000);
}

/* Ctrl+Z (Cmd+Z on a Mac) undoes the last save while its message shows. */
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
  if (!lastSave || !toastEl || toastEl.hidden) return;
  if (e.target.closest('input, textarea, select, [contenteditable]')) return;
  if (document.querySelector('dialog[open]')) return;
  e.preventDefault();
  undo();
});

/* Replaces one event with the result of fn: an event, null (delete it) or
   [earlierPart, laterPart] when a series is split. */
function replaceEvent(data, id, fn) {
  const index = data.events.findIndex(e => e && e.id === id);
  if (index < 0) throw new Error('Someone else removed this event. The calendar has been refreshed.');
  const result = fn(clone(data.events[index]), data);
  const parts = Array.isArray(result) ? result.filter(Boolean) : (result ? [result] : []);
  data.events.splice(index, 1, ...parts);
  return data;
}

function takenIds(data) {
  return new Set(data.events.map(e => e && e.id));
}

const SCOPE_TEXT = { this: 'just this date', future: 'this and future dates', all: 'all dates' };


/* ==========================================================================
   5. ADD / EDIT FORM
   ========================================================================== */

const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth'];

function repeatKey(r) {
  if (!r || !r.every) return 'none';
  return `${r.every}|${Number(r.interval) || 1}|${r.every === 'month' ? (r.on || 'weekday') : ''}`;
}

function repeatOptions(date, currentKey) {
  const options = [['none', 'Does not repeat'], ['week|1|', 'Weekly'], ['week|2|', 'Every 2 weeks']];
  if (T.isValidDate(date)) {
    const { y, m, d } = T.dateParts(date);
    const dayName = T.DAY_NAMES[T.weekday(date)];
    const nth = Math.ceil(d / 7);
    if (nth <= 4) options.push(['month|1|weekday', `Monthly on the ${ORDINALS[nth]} ${dayName}`]);
    if (d + 7 > T.daysInMonth(y, m)) options.push(['month|1|last-weekday', `Monthly on the last ${dayName}`]);
    options.push(['month|1|day', `Monthly on day ${d}`]);
  }
  if (currentKey && !options.some(o => o[0] === currentKey)) {
    const [every, n, on] = currentKey.split('|');
    const label = every === 'week' ? `Every ${n} weeks`
      : on === 'day' ? `Every ${n} months, same day` : on === 'last-weekday' ? `Every ${n} months, last weekday` : `Every ${n} months, same weekday`;
    options.push([currentKey, label]);
  }
  return options;
}

/* Puts editor values in one consistent shape so they can be compared. */
function normalize(v, seriesDate) {
  const out = {
    title: (v.title || '').trim(),
    category: v.category || '',
    campus: v.campus || '',
    location: (v.location || '').trim(),
    online: (v.online || '').trim(),
    date: v.date || '',
    endDate: v.endDate && v.endDate > v.date ? v.endDate : v.date || '',
    allDay: Boolean(v.allDay),
    startTime: v.allDay ? '' : (v.startTime || ''),
    endTime: v.allDay ? '' : (v.endTime || ''),
    repeat: null,
    cancelled: Boolean(v.cancelled),
    note: (v.note || '').trim(),
    description: (v.description || '').trim(),
    links: (v.links || []).map(l => {
      const link = { type: l.type, url: (l.url || '').trim() };
      if ((l.label || '').trim()) link.label = l.label.trim();
      return link;
    })
  };
  if (v.repeat && v.repeat.every) {
    const r = { every: v.repeat.every, interval: Number(v.repeat.interval) || 1 };
    if (r.every === 'week') {
      const base = seriesDate || v.date;
      const days = Array.isArray(v.repeat.days) && v.repeat.days.length
        ? v.repeat.days
        : (T.isValidDate(base) ? [T.WEEKDAY_CODES[T.weekday(base)]] : []);
      r.days = [...new Set(days)].sort((a, b) => T.WEEKDAY_CODES.indexOf(a) - T.WEEKDAY_CODES.indexOf(b));
    } else {
      r.on = v.repeat.on || 'weekday';
    }
    r.until = v.repeat.until || '';
    out.repeat = r;
  }
  return out;
}

/* Editor values -> saved event fields (empty ones are dropped on save). */
function toEventFields(v) {
  const fields = {
    title: v.title,
    category: v.category,
    campus: v.campus,
    location: v.location,
    online: v.online,
    date: v.date,
    endDate: v.endDate > v.date ? v.endDate : undefined,
    allDay: v.allDay || undefined,
    startTime: v.allDay ? undefined : v.startTime,
    endTime: v.allDay ? undefined : v.endTime,
    repeat: v.repeat ? clone(v.repeat) : undefined,
    cancelled: v.cancelled || undefined,
    note: v.note,
    description: v.description,
    links: v.links
  };
  if (fields.repeat && fields.repeat.interval === 1) delete fields.repeat.interval;
  return fields;
}

function editorContext(opts) {
  if (opts.mode === 'create') {
    const date = T.isValidDate(opts.date) ? opts.date : api.today();
    return {
      mode: 'create', ev: null, occ: null,
      initial: normalize({ date, startTime: '19:00', endTime: '20:00', campus: CAMPUSES[0].id })
    };
  }
  if (opts.mode === 'occurrence') {
    const occ = findOccurrence(current.data.events, opts.key);
    if (!occ) {
      toast('This event changed since the page loaded. The calendar has been refreshed.', { error: true });
      refresh();
      return null;
    }
    const ev = occ.event;
    if (!isRepeating(ev)) {
      return { mode: 'event', ev, occ: null, initial: normalize(eventValues(ev)) };
    }
    return { mode: 'occurrence', ev, occ, initial: normalize(occurrenceValues(occ), ev.date) };
  }
  const ev = current.data.events[opts.index];
  if (!ev || ev.id !== opts.id) return null;
  return { mode: 'event', ev, occ: null, initial: normalize(eventValues(ev), ev.date) };
}

function eventValues(ev) {
  return {
    title: ev.title, category: ev.category, campus: ev.campus, location: ev.location, online: ev.online,
    date: ev.date, endDate: ev.endDate, allDay: ev.allDay, startTime: ev.startTime, endTime: ev.endTime,
    repeat: ev.repeat, cancelled: ev.cancelled, note: ev.note, description: ev.description,
    links: Array.isArray(ev.links) ? ev.links : []
  };
}

/* An (i) button that shows a short explanation. */
function infoTip(id, about, text) {
  const help = h('p', { class: 'cal-tip-text', id, hidden: true }, text);
  const button = h('button', { type: 'button', class: 'cal-tip', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': `About ${about}` }, 'i');
  button.addEventListener('click', () => {
    const open = help.hidden;
    help.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  });
  return { button, help };
}

function field(id, label, control, { required = false, full = false, tip = null, extra = null } = {}) {
  const t = tip ? infoTip(`${id}-tip`, label, tip) : null;
  const err = h('p', { class: 'cal-err', id: `${id}-err`, hidden: true });
  const warn = h('p', { class: 'cal-warn', id: `${id}-warn`, hidden: true });
  control.id = id;
  return h('div', { class: 'cal-field' + (full ? ' full' : ''), 'data-field': id },
    h('div', { class: 'cal-field-head' },
      h('label', { for: id }, label, required ? h('span', { class: 'cal-req' }, ' (required)') : null),
      t ? t.button : null),
    t ? t.help : null,
    control,
    extra,
    err,
    warn);
}

function openEditor(opts) {
  const ctx = editorContext(opts);
  if (!ctx) return;
  const { mode, ev, occ, initial } = ctx;
  const seriesDate = ev && isRepeating(ev) ? ev.date : null;
  const opener = document.activeElement;
  let dirty = false;
  let warned = false;

  /* ----- controls ----- */
  const title = h('input', { type: 'text', maxlength: '120', value: initial.title, autocomplete: 'off' });

  const category = h('select', {},
    h('option', { value: '' }, 'Choose…'),
    CATEGORIES.map(top => (top.children && top.children.length)
      ? h('optgroup', { label: top.name }, top.children.map(c => h('option', { value: c.id }, `${top.name}: ${c.name}`)))
      : h('option', { value: top.id }, top.name)));
  category.value = categoryInfo(initial.category) && categoryInfo(initial.category).isLeaf ? initial.category : '';

  const campus = h('select', {},
    CAMPUSES.map(c => h('option', { value: c.id }, c.name)),
    h('option', { value: 'all' }, 'All campuses'));
  campus.value = initial.campus || CAMPUSES[0].id;

  const place = h('input', { type: 'text', value: initial.location, autocomplete: 'off' });
  const online = h('input', { type: 'url', value: initial.online, placeholder: 'https://', autocomplete: 'off' });
  const date = h('input', { type: 'date', value: initial.date });
  const allDay = h('input', { type: 'checkbox' });
  allDay.checked = initial.allDay;
  const multiDay = h('input', { type: 'checkbox' });
  multiDay.checked = initial.endDate > initial.date;
  const endDate = h('input', { type: 'date', value: initial.endDate });
  const startTime = h('input', { type: 'time', value: initial.startTime || '19:00' });
  const endTime = h('input', { type: 'time', value: initial.endTime || '20:00' });

  const repeat = h('select', {});
  const dayBoxes = T.WEEKDAY_CODES.map((code, i) => {
    const box = h('input', { type: 'checkbox', value: code });
    box.checked = Boolean(initial.repeat && initial.repeat.days && initial.repeat.days.includes(code));
    return h('label', {}, box, T.DAY_SHORT[i]);
  });
  const until = h('input', { type: 'date', value: initial.repeat ? initial.repeat.until : '' });
  const cancelled = h('input', { type: 'checkbox' });
  cancelled.checked = initial.cancelled;
  const note = h('input', { type: 'text', maxlength: '160', value: initial.note, autocomplete: 'off' });
  const description = h('textarea', { rows: '3' });
  description.value = initial.description;

  const linkRows = h('div', { class: 'cal-links' });
  const addLink = h('button', { type: 'button', class: 'cal-pillbtn secondary' }, icon('plus'), 'Add link');

  function linkRow(link) {
    const n = linkRows.children.length + 1;
    const type = h('select', { 'aria-label': `Link ${n} type` }, LINK_TYPES.map(t => h('option', { value: t.id }, t.name)));
    type.value = link.type && linkType(link.type) ? link.type : LINK_TYPES[0].id;
    const url = h('input', { type: 'url', placeholder: 'https://', value: link.url || '', 'aria-label': `Link ${n} address` });
    const label = h('input', { type: 'text', class: 'cal-link-label', placeholder: 'Label, like “Slides”', value: link.label || '', 'aria-label': `Link ${n} label` });
    const tipId = `calLinkTip${Math.random().toString(36).slice(2, 8)}`;
    const tip = infoTip(tipId, 'this link type', linkType(type.value).help);
    const remove = h('button', { type: 'button', class: 'cal-x', 'aria-label': `Remove link ${n}` }, icon('close'));
    const row = h('div', { class: 'cal-link-row' }, type, url, h('span', { class: 'cal-link-tools' }, tip.button, remove), label, tip.help);
    const sync = () => {
      label.hidden = type.value !== 'other';
      tip.help.textContent = linkType(type.value).help;
    };
    type.addEventListener('change', sync);
    remove.addEventListener('click', () => {
      row.remove();
      dirty = true;
      addLink.focus();
    });
    sync();
    return row;
  }
  for (const link of initial.links) linkRows.append(linkRow(link));
  addLink.addEventListener('click', () => {
    const row = linkRow({});
    linkRows.append(row);
    row.querySelector('select').focus();
  });

  /* ----- layout ----- */
  const timeFields = h('div', { class: 'cal-field-pair full' },
    field('edStart', 'Start time', startTime, { required: true }),
    field('edEnd', 'End time', endTime, { required: true }));
  const endDateField = field('edEndDate', 'End date', endDate, { required: true });
  const daysField = h('fieldset', { class: 'cal-field full', 'data-field': 'edDays' },
    h('legend', {}, 'Repeats on'),
    h('div', { class: 'cal-days' }, dayBoxes));
  const untilField = field('edUntil', 'Last date', until, {
    required: true,
    tip: 'The last date this repeats. Most meetings are set one semester at a time. To skip one date (like Thanksgiving), save first, then open that date on the calendar and choose Delete → Just this date.'
  });

  const skipped = ev && Array.isArray(ev.skip) && ev.skip.length ? skippedDatesField(ev) : null;
  const linksTip = infoTip('edLinksTip', 'links',
    'Optional. For Senate meetings: the legislation on the agenda, the minutes and votes, and the recording. Add each to the date it belongs to. The (i) next to a link explains its type.');

  const form = h('form', { class: 'cal-form', novalidate: true },
    field('edTitle', 'Title', title, { required: true, full: true }),
    field('edCategory', 'Body', category, {
      required: true,
      tip: 'Who runs it. Senate committee meetings go under their committee, so visitors can filter for them. New bodies are added by the CTO in calendar/config.js.'
    }),
    field('edCampus', 'Campus', campus, { required: true }),
    field('edLocation', 'Location', place, {
      full: true,
      tip: 'Building and room, like “Stewart Center (STEW) 214.” Leave it blank for online-only events.'
    }),
    field('edOnline', 'Online link', online, {
      full: true,
      tip: 'Only if people can join online. Must be a full address starting with https://.'
    }),
    field('edDate', 'Date', date, { required: true }),
    h('div', { class: 'cal-field cal-checks' },
      h('span', { class: 'cal-field-label' }, 'Options'),
      h('label', { class: 'cal-check' }, allDay, 'All day'),
      h('label', { class: 'cal-check' }, multiDay, 'Ends on a different day')),
    endDateField,
    timeFields,
    field('edRepeat', 'Repeats', repeat, {
      full: true,
      tip: 'Repeating events are entered once. To change one date later, open it on the calendar and choose Edit; you’ll be asked whether the change is for just that date, that date and later ones, or all dates.'
    }),
    daysField,
    untilField,
    skipped,
    h('div', { class: 'cal-field full' },
      h('span', { class: 'cal-field-label' }, 'Status'),
      h('label', { class: 'cal-check' }, cancelled, 'Cancelled (stays on the calendar, marked Cancelled)')),
    field('edNote', 'Note', note, {
      full: true,
      tip: 'Optional. A short public note, like “Room change this week” or why it’s cancelled.'
    }),
    field('edDescription', 'Description', description, {
      full: true,
      tip: 'Optional. A sentence or two about the event, in plain text.'
    }),
    h('fieldset', { class: 'cal-field full', 'data-field': 'edLinks' },
      h('legend', {}, 'Links ', linksTip.button),
      linksTip.help,
      linkRows,
      h('div', {}, addLink),
      h('p', { class: 'cal-err', id: 'edLinks-err', hidden: true }))
  );

  const summary = h('div', { class: 'cal-summary', role: 'alert', hidden: true });
  const saveButton = h('button', { type: 'submit', class: 'cal-pillbtn' }, mode === 'create' ? 'Add event' : 'Save');
  const cancelButton = h('button', { type: 'button', class: 'cal-pillbtn secondary' }, 'Cancel');
  form.append(h('div', { class: 'cal-dialog-actions full' }, cancelButton, saveButton));

  const heading = mode === 'create' ? 'Add an event'
    : mode === 'occurrence' ? `Edit “${ev.title}” on ${T.formatDateShort(occ.date)}`
      : `Edit “${ev.title || 'Untitled event'}”`;
  const intro = mode === 'occurrence'
    ? h('p', { class: 'cal-help' }, 'This event repeats. When you save, you’ll choose whether your changes apply to just this date, this and future dates, or all dates.')
    : null;

  const { dialog, close } = openDialog({ title: heading, body: [intro, summary, form], wide: true, onClose: restoreFocus });

  /* ----- behavior ----- */
  let lastDate = initial.date;

  function rebuildRepeat(selected) {
    const key = selected || repeat.value || repeatKey(initial.repeat);
    repeat.replaceChildren(...repeatOptions(date.value, key).map(([value, text]) => h('option', { value }, text)));
    repeat.value = key;
  }

  function syncVisibility() {
    const isAllDay = allDay.checked;
    timeFields.hidden = isAllDay;
    endDateField.hidden = !multiDay.checked;
    const key = repeat.value;
    daysField.hidden = !key.startsWith('week');
    form.querySelector('[data-field="edUntil"]').hidden = key === 'none';
    if (key.startsWith('week') && !dayBoxes.some(l => l.firstChild.checked) && T.isValidDate(date.value)) {
      dayBoxes[T.weekday(date.value)].firstChild.checked = true;
    }
  }

  rebuildRepeat(repeatKey(initial.repeat));
  syncVisibility();

  date.addEventListener('change', () => {
    // When a weekly schedule follows the start date's weekday, keep it in step.
    if (mode !== 'occurrence' && T.isValidDate(lastDate) && T.isValidDate(date.value)) {
      const checked = dayBoxes.filter(l => l.firstChild.checked).map(l => l.firstChild.value);
      if (checked.length === 1 && checked[0] === T.WEEKDAY_CODES[T.weekday(lastDate)]) {
        dayBoxes.forEach(l => { l.firstChild.checked = l.firstChild.value === T.WEEKDAY_CODES[T.weekday(date.value)]; });
      }
    }
    if (!multiDay.checked || endDate.value < date.value) endDate.value = date.value;
    lastDate = date.value;
    rebuildRepeat();
  });
  for (const el of [allDay, multiDay, repeat]) el.addEventListener('change', syncVisibility);
  form.addEventListener('input', () => {
    dirty = true;
    if (warned) {
      warned = false;
      saveButton.textContent = mode === 'create' ? 'Add event' : 'Save';
    }
  });
  form.addEventListener('change', () => { dirty = true; });
  cancelButton.addEventListener('click', () => {
    if (!dirty || window.confirm('Discard your changes?')) close();
  });
  dialog.addEventListener('cancel', e => {
    if (dirty && !window.confirm('Discard your changes?')) e.preventDefault();
  });

  function readValues() {
    const key = repeat.value;
    let rep = null;
    if (key !== 'none') {
      const [every, interval, on] = key.split('|');
      rep = { every, interval: Number(interval) || 1, until: until.value };
      if (every === 'week') rep.days = dayBoxes.filter(l => l.firstChild.checked).map(l => l.firstChild.value);
      else rep.on = on || 'weekday';
    }
    const links = [...linkRows.querySelectorAll('.cal-link-row')].map(row => ({
      type: row.querySelector('select').value,
      url: row.querySelector('input[type="url"]').value,
      label: row.querySelector('select').value === 'other' ? row.querySelector('.cal-link-label').value : ''
    })).filter(l => l.url.trim() || l.label.trim());
    return normalize({
      title: title.value, category: category.value, campus: campus.value, location: place.value,
      online: online.value, date: date.value, endDate: multiDay.checked ? endDate.value : date.value,
      allDay: allDay.checked, startTime: startTime.value, endTime: endTime.value, repeat: rep,
      cancelled: cancelled.checked, note: note.value, description: description.value, links
    }, mode === 'occurrence' ? seriesDate : null);
  }

  const FIELD_IDS = {
    title: 'edTitle', category: 'edCategory', campus: 'edCampus', location: 'edLocation',
    online: 'edOnline', date: 'edDate', endDate: 'edEndDate', startTime: 'edStart', endTime: 'edEnd',
    repeat: 'edRepeat', until: 'edUntil', links: 'edLinks'
  };

  function showMessages(errors, warnings) {
    for (const p of form.querySelectorAll('.cal-err, .cal-warn')) {
      p.hidden = true;
      p.textContent = '';
    }
    for (const c of form.querySelectorAll('[aria-invalid]')) {
      c.removeAttribute('aria-invalid');
      c.removeAttribute('aria-describedby');
    }
    const put = (list, kind) => {
      for (const m of list) {
        const id = FIELD_IDS[m.field] || 'edTitle';
        const p = form.querySelector(`#${id}-${kind}`);
        if (!p) continue;
        p.textContent = p.textContent ? `${p.textContent} ${m.message}` : m.message;
        p.hidden = false;
        const control = form.querySelector(`#${id}`);
        if (control) {
          if (kind === 'err') control.setAttribute('aria-invalid', 'true');
          const ids = new Set((control.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
          ids.add(p.id);
          control.setAttribute('aria-describedby', [...ids].join(' '));
        }
      }
    };
    put(errors, 'err');
    put(warnings, 'warn');
  }

  function check(values) {
    const candidate = { id: ev ? ev.id : 'new-event', ...toEventFields(values) };
    if (mode === 'occurrence' && candidate.repeat && candidate.repeat.until && candidate.repeat.until < candidate.date) {
      candidate.repeat = { ...candidate.repeat, until: candidate.date };
    }
    const result = validateEvent(candidate);
    if (values.repeat && values.repeat.every === 'week' && !values.repeat.days.length) {
      result.errors.push({ field: 'repeat', message: 'Pick at least one day of the week.' });
    }
    return result;
  }

  if (mode === 'event') {
    const first = check(initial);
    showMessages(first.errors, []);
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const values = readValues();
    const { errors, warnings } = check(values);
    showMessages(errors, warnings);
    if (errors.length) {
      summary.textContent = `Fix ${plural(errors.length, 'problem')} before saving.`;
      summary.hidden = false;
      const firstBad = form.querySelector('[aria-invalid="true"]');
      if (firstBad) firstBad.focus();
      return;
    }
    if (warnings.length && !warned) {
      warned = true;
      summary.textContent = 'Check the highlighted note, then press Save again if it’s right.';
      summary.hidden = false;
      saveButton.textContent = 'Save anyway';
      return;
    }
    summary.hidden = true;

    const saved = await saveFromEditor({ mode, ev, occ, initial, values });
    if (saved) {
      dirty = false;
      close();
    }
  });

  function restoreFocus() {
    if (opener && document.contains(opener)) opener.focus();
    else {
      const target = document.getElementById('calPanelTitle') || document.getElementById('calTitle');
      if (target) target.focus();
    }
  }

  title.focus();
}

function skippedDatesField(ev) {
  const list = h('div', { class: 'cal-skipped' });
  for (const d of ev.skip) {
    const restore = h('button', { type: 'button', class: 'cal-linkbtn' }, 'Bring back');
    const item = h('span', {}, `${T.formatDateShort(d)} `, restore);
    restore.addEventListener('click', async () => {
      const ok = await commit(data => replaceEvent(data, ev.id, cur => {
        cur.skip = (cur.skip || []).filter(x => x !== d);
        if (!cur.skip.length) delete cur.skip;
        return cur;
      }), `Calendar: bring back "${ev.title}" on ${T.formatMonthDay(d, true)}`);
      if (ok) item.remove();
    });
    list.append(item);
  }
  return h('div', { class: 'cal-field full' },
    h('span', { class: 'cal-field-label' }, 'Removed dates'),
    list);
}

async function saveFromEditor({ mode, ev, occ, initial, values }) {
  if (mode === 'create') {
    return commit(data => {
      data.events.push({ id: makeId(values.title, values.date, takenIds(data)), ...toEventFields(values) });
      return data;
    }, `Calendar: add "${values.title}" on ${T.formatMonthDay(values.date, true)}`);
  }

  if (mode === 'event') {
    return commit(data => replaceEvent(data, ev.id, cur => {
      const next = { id: cur.id, ...toEventFields(values), skip: cur.skip, changes: cur.changes };
      return pruneOrphans(next);
    }), `Calendar: edit "${values.title}"`);
  }

  // One date of a repeating event
  const fields = changedFields(initial, values);
  if (!fields.length) {
    toast('Nothing changed.');
    return true;
  }
  const seriesOnly = seriesOnlyFields(fields);
  const names = { category: 'body', allDay: 'all-day setting', repeat: 'repeat schedule' };
  const scope = await chooseScope({
    title: 'Save changes to a repeating event',
    question: `“${ev.title}” repeats. Apply your changes to:`,
    occ,
    disableThis: seriesOnly.length
      ? `You changed the ${seriesOnly.map(f => names[f] || f).join(' and ')}, which can’t differ for a single date.`
      : null
  });
  if (!scope) return false;

  // Keep the edited date open afterwards, even if it moved or the series split.
  let newKey = null;
  const ok = await commit(data => replaceEvent(data, ev.id, cur => {
    if (scope === 'this') {
      newKey = occ.key;
      return editOneDate(cur, occ.originalDate, values, fields);
    }
    if (scope === 'all') {
      const next = editAllDates(cur, occ.originalDate, occ.date, values, fields);
      newKey = `${next.id}@${T.addDays(occ.originalDate, fields.includes('date') ? T.diffDays(values.date, occ.date) : 0)}`;
      return next;
    }
    const parts = editFutureDates(cur, occ.originalDate, occ.date, values, fields,
      makeId(values.title, occ.originalDate, takenIds(data)));
    const later = parts[1];
    newKey = `${later.id}@${T.addDays(occ.originalDate, fields.includes('date') && !parts[0] ? T.diffDays(values.date, occ.date) : 0)}`;
    if (parts[0] && fields.includes('date')) newKey = `${later.id}@${later.date}`;
    return parts;
  }), `Calendar: edit "${ev.title}" on ${T.formatMonthDay(occ.date, true)} (${SCOPE_TEXT[scope]})`);
  if (ok) followEvent(newKey);
  return ok;
}

/* Re-opens an event in the day panel after its key changed. */
function followEvent(key) {
  const o = key ? findOccurrence(api.events, key) : null;
  if (!o || api.state.view === 'upcoming') return;
  api.state.day = o.date;
  api.state.date = o.date;
  api.state.event = key;
  api.writeUrl(false);
  api.render();
}


/* ==========================================================================
   6. CANCEL, RESTORE AND DELETE
   ========================================================================== */

async function cancelFlow(o) {
  const ev = rawEvent(o.eventId);
  if (!ev) return;
  const reason = h('input', { type: 'text', id: 'calCancelNote', maxlength: '160', autocomplete: 'off' });
  const extra = h('div', { class: 'cal-form' },
    h('div', { class: 'cal-field full' },
      h('label', { for: 'calCancelNote' }, 'Reason ', h('span', { class: 'cal-req' }, '(optional, shown to visitors)')),
      reason));
  let scope;
  if (isRepeating(ev)) {
    scope = await chooseScope({ title: 'Cancel a repeating event', question: `“${o.title}” repeats. Cancel:`, occ: o, extra, focus: reason });
  } else {
    scope = await choose({
      title: 'Cancel this event',
      text: `“${o.title}” stays on the calendar, marked Cancelled, so people who planned to go can see it isn’t happening.`,
      extra,
      focus: reason,
      choices: [{ value: 'all', label: 'Cancel event', danger: true }],
      cancelLabel: 'Keep it'
    });
  }
  if (!scope) return;
  const note = reason.value.trim();
  await commit(data => replaceEvent(data, o.eventId, cur =>
    cancelDates(cur, o.originalDate, scope, true, note, makeId(cur.title, o.originalDate, takenIds(data)))),
  `Calendar: cancel "${o.title}" on ${T.formatMonthDay(o.date, true)}${isRepeating(ev) ? ` (${SCOPE_TEXT[scope]})` : ''}`);
}

async function restoreFlow(o) {
  const ev = rawEvent(o.eventId);
  if (!ev) return;
  const cancelledHere = ev.changes && ev.changes[o.originalDate] && ev.changes[o.originalDate].cancelled === true;
  let scope = 'this';
  if (isRepeating(ev) && !cancelledHere) {
    scope = await chooseScope({ title: 'Restore a repeating event', question: `“${o.title}” repeats. Restore:`, occ: o });
    if (!scope) return;
  } else if (!isRepeating(ev)) {
    scope = 'all';
  }
  await commit(data => replaceEvent(data, o.eventId, cur =>
    cancelDates(cur, o.originalDate, scope, false, '', makeId(cur.title, o.originalDate, takenIds(data)))),
  `Calendar: restore "${o.title}" on ${T.formatMonthDay(o.date, true)}`);
}

async function deleteFlow(o) {
  const ev = rawEvent(o.eventId);
  if (!ev) return;
  let scope;
  if (isRepeating(ev)) {
    scope = await chooseScope({
      title: 'Delete a repeating event',
      question: `“${o.title}” repeats. Delete:`,
      occ: o,
      danger: true,
      hint: 'If it’s just not happening, Cancel is usually better: it stays on the calendar marked Cancelled.'
    });
  } else {
    scope = await choose({
      title: 'Delete this event',
      text: `Delete “${o.title}” on ${T.formatDateShort(o.date)}? If it’s just not happening, Cancel is usually better: it stays on the calendar marked Cancelled.`,
      choices: [{ value: 'all', label: 'Delete event', danger: true }],
      cancelLabel: 'Keep it'
    });
  }
  if (!scope) return;
  await commit(data => replaceEvent(data, o.eventId, cur => deleteDates(cur, o.originalDate, scope)),
    `Calendar: delete "${o.title}" on ${T.formatMonthDay(o.date, true)}${isRepeating(ev) ? ` (${SCOPE_TEXT[scope]})` : ''}`);
}


/* ==========================================================================
   7. SMALL DIALOGS
   ========================================================================== */

function openDialog({ title, body, wide = false, onClose = null }) {
  const id = `calDlg${Math.random().toString(36).slice(2, 8)}`;
  const dialog = h('dialog', { class: 'cal-dialog' + (wide ? ' is-wide' : ''), 'aria-labelledby': id });
  const closeButton = h('button', { type: 'button', class: 'cal-x', 'aria-label': 'Close' }, icon('close'));
  dialog.append(h('div', { class: 'cal-dialog-inner' },
    h('div', { class: 'cal-dialog-head' }, h('h2', { id }, title), closeButton),
    body));
  document.body.append(dialog);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (dialog.open) dialog.close();
  };
  closeButton.addEventListener('click', () => {
    dialog.dispatchEvent(new Event('cancel', { cancelable: true })) && close();
  });
  dialog.addEventListener('close', () => {
    closed = true;
    dialog.remove();
    if (onClose) onClose();
  });
  dialog.showModal();
  return { dialog, close };
}

/* Shows choices; resolves with the chosen value, or null. */
function choose({ title, text, extra = null, choices, cancelLabel = 'Cancel', focus = null, hint = null }) {
  return new Promise(resolve => {
    let result = null;
    const opener = document.activeElement;
    const buttons = choices.map(c => {
      const b = h('button', { type: 'button', disabled: c.disabled || null, class: c.danger ? 'is-danger' : null },
        h('strong', {}, c.label),
        c.detail ? h('span', {}, c.detail) : null);
      b.addEventListener('click', () => {
        result = c.value;
        close();
      });
      return b;
    });
    const cancel = h('button', { type: 'button', class: 'cal-pillbtn secondary' }, cancelLabel);
    const { close } = openDialog({
      title,
      body: [
        text ? h('p', {}, text) : null,
        extra,
        h('div', { class: 'cal-scope' }, buttons),
        hint ? h('p', { class: 'cal-help' }, hint) : null,
        h('div', { class: 'cal-dialog-actions' }, cancel)
      ],
      onClose: () => {
        if (opener && document.contains(opener)) opener.focus();
        resolve(result);
      }
    });
    cancel.addEventListener('click', close);
    const first = focus || buttons.find(b => !b.disabled);
    if (first) first.focus();
  });
}

/* Just this date / This and future dates / All dates */
function chooseScope({ title, question, occ, extra = null, focus = null, disableThis = null, danger = false, hint = null }) {
  const day = T.formatDateShort(occ.date);
  return choose({
    title,
    text: question,
    extra,
    focus,
    hint,
    choices: [
      { value: 'this', label: 'Just this date', detail: disableThis || day, disabled: Boolean(disableThis), danger },
      { value: 'future', label: 'This and future dates', detail: `${day} and every date after it`, danger },
      { value: 'all', label: 'All dates', detail: 'Every date in the series, including past ones', danger }
    ]
  });
}
