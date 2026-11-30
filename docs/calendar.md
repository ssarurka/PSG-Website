# PSG calendar

The calendar page (`calendar.html`) lists every PSG meeting and event that's open to the public. Visitors can browse it as an upcoming list, a week or a month; filter it; add events to their own calendars; and subscribe. Admins edit it right on the page.

- [For calendar admins](#for-calendar-admins)
- [For the CTO](#for-the-cto)

---

## For calendar admins

### What belongs on the calendar

- **Yes:** meetings the governing documents open to the public (Senate meetings and Senate committee meetings), Cabinet office hours, and any PSG event advertised to students.
- **No:** Supreme Court meetings, or anything else that isn't open to the public.
- **Everything you save is public.** GitHub also keeps every past version, so private details can't be fully erased later. If you're unsure whether something is public, leave it off and ask.

### Signing in

1. On the Calendar page, scroll to the bottom and choose **PSG admins: sign in to edit**.
2. Sign in with GitHub. Until the CTO sets up one-click sign-in, paste a GitHub token instead (the sign-in window explains how).
3. You need a GitHub account with write access to the website repository. Ask the CTO to add you.

You stay signed in until you close the tab. **Sign out** is in the dark admin bar at the top of the calendar.

### Adding an event

Choose **Add event** in the admin bar, or open a day and choose **Add event on …**. Fill in:

| Field | Notes |
|---|---|
| Title | Required. |
| Body | Required. Senate committee meetings go under their committee, so visitors can filter for them. |
| Campus | Required. |
| Location | Building and room, like "Stewart Center (STEW) 214". Leave it blank for online-only events. |
| Online link | Only if people can join online. |
| Date and times | Times are Eastern. Use "All day" for things like Purdue Day at the Statehouse, and "Ends on a different day" for multi-day events. |
| Repeats | Weekly, every 2 weeks, or monthly, plus the last date. Enter a semester at a time. |
| Cancelled and Note | See "Cancelling or deleting" below. The note is a short public line, like "Room change this week." |
| Description | Optional, plain text. |
| Links | Optional: legislation, agenda, minutes and votes, recording, RSVP or other. The (i) next to each explains it. |

Fields left empty never appear on the calendar.

### Changing one date of a repeating event

Open the date on the calendar and choose **Edit**. When you save, you'll be asked where the change applies:

- **Just this date:** for example, a room change for one week, or adding that meeting's minutes and recording.
- **This and future dates:** for example, the Senate moves to a new room for the rest of the semester. Earlier meetings keep the old room.
- **All dates:** for example, fixing a typo in the title. This includes past dates.

Changing the body, the all-day setting or the repeat schedule can't apply to just one date, so that option is greyed out.

### Cancelling or deleting

- **Cancel** when something that was announced isn't happening. It stays on the calendar marked "Cancelled" (with your reason, if you add one), so people who planned to go can see it. Subscribers' calendars show it as cancelled too. **Restore** undoes a cancellation.
- **Delete** when it should never have been there. For a repeating event, **Delete → Just this date** removes one date, like a meeting over Thanksgiving break. The editor's "Removed dates" list can bring a date back.

### Undo and mistakes

- After every save, a **Saved · Undo** message shows for 10 seconds. Ctrl+Z (Cmd+Z on a Mac) does the same.
- The editor won't save an event with missing pieces, and it warns about things that look like typos, such as a 3 a.m. start.
- If an event ever ends up with an error, the calendar hides it from visitors instead of breaking. The admin bar lists it with a **Fix** button.
- Older mistakes: every save is recorded on GitHub, so the CTO can restore any earlier version.

### When changes show up

Saving updates GitHub immediately, and the public site shows the change about a minute later, once Vercel republishes it (see [Hosting](#hosting-and-how-fast-changes-go-live)). Subscribed calendar apps check every few hours, so a last-minute change can take a while to reach someone's phone. The website itself is always the most current.

Admin mode always edits the live calendar, even when you open it from a Vercel preview link.

### Trying it without touching the real calendar

On your own computer, run a local web server in the website folder (for example `python -m http.server 8766`) and open `http://localhost:8766/calendar.html?sample`. That loads made-up sample events. Choose **PSG admins: sign in to edit**, then **Use local test mode**. Changes stay in your browser, and **Reset test data** starts over.

---

## For the CTO

### Files

| Path | What it is |
|---|---|
| `calendar.html` | The calendar page. |
| `calendar/config.js` | **Settings you might change:** categories (bodies), campuses, link types, where events are saved, sign-in address, day panel hours. |
| `calendar/calendar.js` | The public calendar (views, filters, day panel, add to calendar, subscribe). |
| `calendar/admin.js` | Admin mode. Only loads for people who sign in. |
| `calendar/recurrence.js`, `series.js`, `validate.js`, `time.js`, `ics.js`, `serialize.js` | Repeating events, editing scopes, checks, Eastern time, calendar files and the saved file format. |
| `calendar/home-strip.js` | The "Upcoming events" strip on the home page. |
| `calendar/calendar.css` | Calendar styles (uses the colors and fonts from `styles.css`). |
| `data/events.json` | **The events.** Edited by admin mode. |
| `data/events.sample.json` | Made-up events for testing on localhost (`?sample`). Never shown on the live site. |
| `feeds/*.ics` | Subscription feeds, rebuilt automatically. Don't edit them by hand. |
| `scripts/` | `validate-events.js` (checks the events) and `build-feeds.js` (builds the feeds). |
| `tests/` | Automated tests. Run `npm test` (Node 20 or newer). |
| `.github/workflows/calendar.yml` | Runs the tests and checks on every change, and rebuilds the feeds on `main`. |
| `admin-auth/worker.js` | The small sign-in service for one-click GitHub sign-in. |

The site still has no build step. Everything runs as plain files in the browser.

### Adding a body, committee or event type

Edit `CATEGORIES` in `calendar/config.js`. The filter menu, colors, phone legend, day counts, editor and feeds all update from that list. For example, to add the Board of Directors once its meetings are confirmed public, add the commented-out entry in that file, with its committees as `children`. Ad hoc Senate committees are added the same way under Senate.

Never change a category's `id` once events use it; rename its `name` instead. Campuses (`CAMPUSES`) and link types (`LINK_TYPES`) work the same way.

### Admin access

Admins need **write access** to the repository (repository **Settings → Collaborators**). While the repository belongs to a personal account, only its owner can add collaborators. Moving it to a PSG GitHub organization fixes that and allows tighter permissions.

### Sign-in

**Token sign-in works now.** The admin pastes a GitHub personal access token, and it's kept only until the tab closes. On a repository owned by someone else's personal account, GitHub only lets collaborators use a classic token with the `repo` scope. Once the repository is in a PSG organization, fine-grained tokens limited to this one repository will work and are safer.

**One-click "Sign in with GitHub"** needs the small service in `admin-auth/worker.js`. It holds the one secret a static site can't, and it stores nothing. Setup takes about 20 minutes:

1. **Create a GitHub App** (ideally owned by the PSG organization): GitHub **Settings → Developer settings → GitHub Apps → New GitHub App**.
   - Callback URL: `https://<your-worker>.workers.dev/callback`
   - Turn off Webhook.
   - Repository permissions: **Contents: Read and write**. Metadata (read-only) is added automatically.
   - Keep "Expire user authorization tokens" on.
   - After creating it, **generate a client secret** and **install the app on the website repository only**.
2. **Create a Cloudflare Worker** (the free plan is enough), paste in `admin-auth/worker.js` and add these variables:
   - `GITHUB_CLIENT_ID`: from the app.
   - `GITHUB_CLIENT_SECRET`: from the app. Add it as a secret.
   - `ALLOWED_ORIGINS`: the site's address, for example `https://purduestudentgov.org`. To test locally, also add `http://localhost:8766`, separated by a comma.
3. **Put the Worker's address in `authServiceUrl`** in `calendar/config.js`.

Signing in this way only works for people who also have write access to the repository.

Since the site runs on Vercel, this service could instead be adapted into a Vercel Function in the same project, which avoids a separate Cloudflare account. It isn't built that way yet.

### Hosting and how fast changes go live

The site is hosted on **Vercel**, connected to this GitHub repository. In Vercel's project settings, use the "Other" framework preset with no build command; the site is plain files.

- **Every push to `main` republishes the site.** Every admin save is a commit to `main`, so saved events reach visitors in about a minute. When the subscription feeds update, that's one more commit and one more deployment.
- **Pull requests and other branches get preview links.** The public calendar works on them, but admin mode always saves to the live calendar on `main`, even from a preview link. To try saving safely, use `?branch=` on your own computer (below).
- **The repository must be public, or the Vercel project on the Pro plan.** Vercel's free Hobby plan [doesn't support collaboration on private repositories](https://vercel.com/docs/deployments/troubleshoot-project-collaboration): only commits by the Vercel project's owner deploy. Calendar saves are commits by each admin, so on a private repository they'd never go live. If Vercel shows deployments as blocked with "does not support collaboration", this is why.
- **Deployments per day are capped** on Vercel's free plan. Normal editing stays well under the cap. If saves ever stop showing up, check the project's Deployments page on Vercel.

Once the public address is final, set `calendarPageUrl` in `calendar/config.js` (for example `https://purduestudentgov.org/calendar.html`), so subscription feeds can link back to each event.

### Testing admin mode against a branch

On your own computer, add `?branch=NAME` to the calendar address (for example `http://localhost:8766/calendar.html?branch=my-test`) and sign in with GitHub or a token. Saves then go to that branch instead of the live calendar, and the admin bar says so. This only works on localhost.

### The automatic check

`.github/workflows/calendar.yml` runs on every change to the events or calendar code:

- It runs the tests and checks every event. A red X on a commit means an event has a problem; it's hidden from the calendar until fixed, and the run's log says which event and why.
- On `main`, it rebuilds `feeds/*.ics` and commits them. If `main` is protected against direct pushes, allow GitHub Actions to push, or the feeds won't update. The feed commit makes Vercel deploy a second time, which is expected.

### The events file

Admin mode writes `data/events.json` in a fixed order with empty fields left out, so each save's change on GitHub is small and readable. A repeating event looks like this:

```json
{
  "id": "student-senate-meeting-2026-08-26",
  "title": "Student Senate meeting",
  "category": "senate-full",
  "campus": "west-lafayette",
  "location": "Stewart Center (STEW) 214",
  "date": "2026-08-26",
  "startTime": "19:00",
  "endTime": "21:00",
  "repeat": { "every": "week", "until": "2026-12-09" },
  "skip": ["2026-11-25"],
  "changes": {
    "2026-12-02": {
      "location": "Purdue Memorial Union (PMU) 118",
      "links": [{ "type": "minutes", "url": "https://..." }]
    }
  }
}
```

- `repeat.every` is `week` or `month`.
- `interval` (every N weeks), `days` (like `["MO","WE"]`) and `on` (`weekday`, `last-weekday` or `day`, for monthly) are optional.
- `skip` lists removed dates.
- `changes` holds edits to single dates, keyed by the date's original date.

The full field list is at the top of `calendar/recurrence.js`.

### Later: importing from Outlook and SharePoint

The Senate keeps its calendar in Outlook and the Board of Directors in SharePoint. A future importer should create draft events that an admin approves before they're saved, never publish automatically, and skip anything not open to the public.
