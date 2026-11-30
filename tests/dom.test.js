import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakable } from '../calendar/dom.js';

const shown = text => text.replace(/­/g, '|');

test('long words get hidden hyphen points; normal text is untouched', () => {
  assert.equal(breakable('Student Senate meeting'), 'Student Senate meeting');
  assert.equal(shown(breakable('epogiefobijenoviejdoveirjg')), 'epogiefo|bijenovi|ejdoveir|jg');
  assert.equal(breakable('epogiefobijenoviejdoveirjg').replace(/­/g, ''), 'epogiefobijenoviejdoveirjg');
});

test('web and email addresses are left alone so copying them still works', () => {
  const text = 'See https://example.com/a-very-long-path-that-keeps-going or write to someone@example-university.edu';
  assert.equal(breakable(text), text);
});
