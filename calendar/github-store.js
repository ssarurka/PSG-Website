/* ==========================================================================
   PSG CALENDAR - github-store.js
   Loads and saves the events file through GitHub's API, as the signed-in
   admin. Every save is a commit by that admin, so GitHub's history shows
   who changed what. Used by admin.js; it has no page code, so it can also
   be tested from the command line.
   ========================================================================== */

import { SETTINGS } from './config.js';
import { serializeData } from './serialize.js';

export function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(b64) {
  const binary = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0)));
}

function githubError(status, body, repo) {
  const detail = body && body.message ? ` (GitHub said: ${body.message})` : '';
  if (status === 401) return 'Your GitHub sign-in has expired or the token isn’t valid. Sign in again.';
  if (status === 403) return `GitHub refused the request. The account may not have write access, or GitHub is limiting requests${detail}.`;
  if (status === 404) return `GitHub couldn’t find the calendar file. Check that this account can open the ${repo} repository and that calendar/config.js points to the right place.`;
  return `GitHub returned an error (${status})${detail}.`;
}

export class GitHubStore {
  /* target: { owner, repo, branch, path }, normally SETTINGS.github */
  constructor(token, target = SETTINGS.github) {
    this.token = token;
    this.repo = `${target.owner}/${target.repo}`;
    this.branch = target.branch;
    this.path = target.path.split('/').map(encodeURIComponent).join('/');
  }

  async request(method, url, body, accept = 'application/vnd.github+json') {
    let res;
    try {
      res = await fetch(`https://api.github.com${url}`, {
        method,
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: accept,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (e) {
      throw new Error('Couldn’t reach GitHub. Check your internet connection and try again.');
    }
    if (accept !== 'application/vnd.github+json' && res.ok) return res.text();
    let json = null;
    try { json = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok) {
      const error = new Error(githubError(res.status, json, this.repo));
      error.status = res.status;
      error.conflict = res.status === 409 || (res.status === 422 && /sha/i.test((json && json.message) || ''));
      throw error;
    }
    return json;
  }

  /* Returns the GitHub username, or throws if it can't save. */
  async checkAccess() {
    const me = await this.request('GET', '/user');
    let repo;
    try {
      repo = await this.request('GET', `/repos/${this.repo}`);
    } catch (e) {
      if (e.status === 404) throw new Error(`The GitHub account ${me.login} can’t see the ${this.repo} repository. Ask the CTO to add it as a collaborator.`);
      throw e;
    }
    if (!repo.permissions || !repo.permissions.push) {
      throw new Error(`The GitHub account ${me.login} can view but not edit the ${this.repo} repository. Ask the CTO for write access.`);
    }
    return me.login;
  }

  async load() {
    const ref = encodeURIComponent(this.branch);
    let file;
    try {
      file = await this.request('GET', `/repos/${this.repo}/contents/${this.path}?ref=${ref}`);
    } catch (e) {
      // checkAccess() already confirmed the repository, so the file or
      // branch is what's missing (for example, before the calendar is merged).
      if (e.status === 404) {
        const error = new Error(`The “${this.branch}” branch of ${this.repo} doesn’t have the calendar file (${decodeURIComponent(this.path)}) yet. ` +
          'It appears once the calendar is merged into that branch. To test before then, open the calendar on your own computer ' +
          'and add ?branch= with the name of a branch that has it (see docs/calendar.md).');
        error.status = 404;
        throw error;
      }
      throw e;
    }
    const text = file.content
      ? fromBase64(file.content)
      : await this.request('GET', `/repos/${this.repo}/contents/${this.path}?ref=${ref}`, null, 'application/vnd.github.raw');
    return { data: JSON.parse(text), version: file.sha };
  }

  async save(data, message, version) {
    const res = await this.request('PUT', `/repos/${this.repo}/contents/${this.path}`, {
      message,
      content: toBase64(serializeData(data)),
      sha: version,
      branch: this.branch
    });
    return { version: res.content.sha };
  }
}
