# PSG-Website

The Purdue Student Government website: plain HTML, CSS and JavaScript with no build step.

## Calendar

`calendar.html` shows public PSG meetings and events. Admins edit it on the page itself. Events are stored in `data/events.json`.

[docs/calendar.md](docs/calendar.md) covers:
- editing events
- adding new bodies or committees
- sign-in setup
- hosting
- the automatic checks

To try the calendar locally:

```
python -m http.server 8766
```

Then open `http://localhost:8766/calendar.html?sample`.

Run the tests (Node 20 or newer):

```
npm test
```
