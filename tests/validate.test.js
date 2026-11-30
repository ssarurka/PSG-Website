import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateEvent, validateData } from '../calendar/validate.js';

const good = {
  id: 'senate-2026-12-02', title: 'Senate meeting', category: 'senate-full', campus: 'west-lafayette',
  location: 'STEW 214', date: '2026-12-02', startTime: '19:00', endTime: '21:00'
};

const fields = r => r.errors.map(e => e.field);

test('a complete event passes', () => {
  const r = validateEvent(good);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

test('missing pieces are errors', () => {
  const r = validateEvent({ ...good, title: ' ', location: '', category: 'senate', endTime: '18:00' });
  assert.deepEqual(fields(r).sort(), ['category', 'endTime', 'location', 'title']);
});

test('online-only events are fine, but the link must be a web address', () => {
  assert.deepEqual(validateEvent({ ...good, location: '', online: 'https://purdue.zoom.us/j/1' }).errors, []);
  assert.deepEqual(fields(validateEvent({ ...good, online: 'purdue.zoom.us/j/1' })), ['online']);
});

test('an early start is a warning, not an error', () => {
  const r = validateEvent({ ...good, startTime: '03:00', endTime: '05:00' });
  assert.deepEqual(r.errors, []);
  assert.match(r.warnings[0].message, /Did you mean p\.m\./);
});

test('repeating events need a last date', () => {
  assert.deepEqual(fields(validateEvent({ ...good, repeat: { every: 'week' } })), ['until']);
  assert.deepEqual(fields(validateEvent({ ...good, repeat: { every: 'fortnight', until: '2026-12-30' } })), ['repeat']);
});

test('changes to single dates are checked too', () => {
  const ev = {
    ...good, repeat: { every: 'week', until: '2026-12-16' },
    changes: { '2026-12-09': { endTime: '18:00' }, '2026-12-10': { location: 'PMU' } }
  };
  const r = validateEvent(ev);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].message, /^Dec 9: The end time/);
  assert.match(r.warnings[0].message, /no longer matches/);
});

test('links need a type and a web address', () => {
  const r = validateEvent({ ...good, links: [{ type: 'minutes', url: 'https://example.com/m' }, { type: 'other', url: 'https://example.com' }, { type: 'x', url: 'https://example.com' }] });
  assert.equal(r.errors.length, 2);
});

test('the file check skips bad events and catches duplicate IDs', () => {
  const report = validateData({ events: [good, { ...good }, { ...good, id: 'Bad ID' }] });
  assert.equal(report.valid.length, 1);
  assert.equal(report.errorCount, 2);
});
