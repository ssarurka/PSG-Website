import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitHubStore, toBase64, fromBase64 } from '../calendar/github-store.js';

const target = { owner: 'psg', repo: 'site', branch: 'main', path: 'data/events.json' };

/* Replaces fetch with a list of canned responses and records each request. */
function fakeFetch(responses) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options, body: options.body ? JSON.parse(options.body) : undefined });
    const r = responses.shift();
    return {
      ok: r.status < 300,
      status: r.status,
      json: async () => r.body,
      text: async () => r.text
    };
  };
  return calls;
}

test('text survives the trip through base64, including accents and curly quotes', () => {
  const text = 'Café “meeting” – ü';
  assert.equal(fromBase64(toBase64(text)), text);
  assert.equal(fromBase64(toBase64(text).replace(/(.{10})/g, '$1\n')), text);
});

test('load reads the file from the right branch and keeps its version', async () => {
  const content = toBase64(JSON.stringify({ events: [{ id: 'a' }] }));
  const calls = fakeFetch([{ status: 200, body: { sha: 'v1', content } }]);
  const store = new GitHubStore('TOKEN', target);
  const loaded = await store.load();
  assert.deepEqual(loaded, { data: { events: [{ id: 'a' }] }, version: 'v1' });
  assert.equal(calls[0].url, 'https://api.github.com/repos/psg/site/contents/data/events.json?ref=main');
  assert.equal(calls[0].headers.Authorization, 'Bearer TOKEN');
});

test('save sends the file, the version it replaces, the branch and a message', async () => {
  const calls = fakeFetch([{ status: 200, body: { content: { sha: 'v2' } } }]);
  const store = new GitHubStore('TOKEN', target);
  const result = await store.save({ events: [] }, 'Calendar: test', 'v1');
  assert.deepEqual(result, { version: 'v2' });
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].body.sha, 'v1');
  assert.equal(calls[0].body.branch, 'main');
  assert.equal(calls[0].body.message, 'Calendar: test');
  assert.match(fromBase64(calls[0].body.content), /"events": \[\]/);
});

test('a save over someone else’s newer change is flagged as a conflict', async () => {
  fakeFetch([{ status: 409, body: { message: 'data/events.json does not match v1' } }]);
  const store = new GitHubStore('TOKEN', target);
  await assert.rejects(store.save({ events: [] }, 'm', 'v1'), e => e.conflict === true && e.status === 409);
});

test('a branch without the events file gets a message that names the branch', async () => {
  fakeFetch([{ status: 404, body: { message: 'Not Found' } }]);
  await assert.rejects(new GitHubStore('TOKEN', target).load(), /“main” branch of psg\/site doesn’t have the calendar file \(data\/events\.json\)/);
});

test('accounts without write access are turned away with a clear message', async () => {
  fakeFetch([
    { status: 200, body: { login: 'someone' } },
    { status: 200, body: { permissions: { push: false, pull: true } } }
  ]);
  await assert.rejects(new GitHubStore('TOKEN', target).checkAccess(), /can view but not edit/);
});
